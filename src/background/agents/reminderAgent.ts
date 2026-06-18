import type { AgentResponse, Reminder } from '../../types'
import { StorageService } from '../services/storageService'
import { AIService } from '../services/aiService'
import { NotificationService } from '../services/notificationService'
import type { UserSettings } from '../../types'

export class ReminderAgent {
  private ai: AIService
  private settings: UserSettings

  constructor(ai: AIService, settings: UserSettings) {
    this.ai = ai
    this.settings = settings
  }

  async execute(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const subAction = this.detectSubAction(userMessage)

    switch (subAction) {
      case 'create':
        return this.createReminder(userMessage, entities)
      case 'list':
        return this.listReminders()
      case 'delete':
        return this.deleteReminder(userMessage, entities)
      default:
        return this.createReminder(userMessage, entities)
    }
  }

  private detectSubAction(message: string): string {
    const lower = message.toLowerCase()
    if (lower.match(/\b(show|list|view|what)\b/)) return 'list'
    if (lower.match(/\b(delete|remove|cancel)\b/)) return 'delete'
    return 'create'
  }

  private async createReminder(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const parsed = await this.parseReminderFromMessage(userMessage, entities)

    if (!parsed) {
      return {
        success: false,
        message: "I couldn't understand the reminder. Try: 'Remind me to drink water in 30 minutes' or 'Remind me every day at 9 AM'.",
        agentUsed: 'reminder',
      }
    }

    const reminder: Reminder = {
      id: `reminder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title: parsed.title,
      message: parsed.message,
      time: parsed.time,
      recurring: parsed.recurring,
      recurringPattern: parsed.recurringPattern,
      recurringInterval: parsed.recurringInterval,
      active: true,
      createdAt: Date.now(),
    }

    await StorageService.saveReminder(reminder)
    await this.scheduleAlarm(reminder)

    const timeStr = this.formatTimeUntil(reminder.time)

    return {
      success: true,
      message: `Got it! I'll remind you to "${reminder.title}" ${timeStr}.${reminder.recurring ? ' This reminder will repeat.' : ''}`,
      cardType: 'reminder',
      cardData: { reminder, upcomingReminders: await this.getUpcomingReminders() },
      agentUsed: 'reminder',
    }
  }

  private async parseReminderFromMessage(
    message: string,
    entities: Record<string, string>
  ): Promise<{
    title: string
    message: string
    time: number
    recurring: boolean
    recurringPattern?: Reminder['recurringPattern']
    recurringInterval?: number
  } | null> {
    const now = Date.now()

    const title = entities.title || await this.extractTitle(message)
    let time = now
    let recurring = false
    let recurringPattern: Reminder['recurringPattern'] | undefined
    let recurringInterval: number | undefined

    if (entities.delay && entities.unit) {
      const delay = parseInt(entities.delay)
      const unit = entities.unit.toLowerCase()
      if (unit.includes('minute') || unit === 'min') time = now + delay * 60 * 1000
      else if (unit.includes('hour') || unit === 'hr') time = now + delay * 60 * 60 * 1000
      else if (unit.includes('day')) time = now + delay * 24 * 60 * 60 * 1000
    } else {
      const parsed = this.parseTimeFromText(message)
      time = parsed.time
      recurring = parsed.recurring
      recurringPattern = parsed.recurringPattern
      recurringInterval = parsed.recurringInterval
    }

    if (!title) return null

    return { title, message: title, time, recurring, recurringPattern, recurringInterval }
  }

  private async extractTitle(message: string): Promise<string> {
    const response = await this.ai.complete(
      [{ role: 'user', content: message }],
      'Extract the reminder title/action from the message. Return ONLY the action (e.g., "Drink water", "Take medicine", "Call mom"). Max 50 chars.',
      100
    )
    return response.content.trim().replace(/^["']|["']$/g, '')
  }

  private parseTimeFromText(message: string): {
    time: number
    recurring: boolean
    recurringPattern?: Reminder['recurringPattern']
    recurringInterval?: number
  } {
    const now = Date.now()
    const lower = message.toLowerCase()

    const minuteMatch = lower.match(/(\d+)\s*(?:minute|min|mins)/i)
    if (minuteMatch) return { time: now + parseInt(minuteMatch[1]) * 60 * 1000, recurring: false }

    const hourMatch = lower.match(/(\d+)\s*(?:hour|hr|hrs)/i)
    if (hourMatch) return { time: now + parseInt(hourMatch[1]) * 60 * 60 * 1000, recurring: false }

    if (lower.match(/\bevery\s+day\b|\bdaily\b/)) {
      const timeMatch = lower.match(/(\d{1,2}):?(\d{2})?\s*(am|pm)/i)
      let scheduledTime = now + 24 * 60 * 60 * 1000
      if (timeMatch) scheduledTime = this.parseClockTime(timeMatch[1], timeMatch[2] || '00', timeMatch[3])
      return { time: scheduledTime, recurring: true, recurringPattern: 'daily', recurringInterval: 24 * 60 * 60 * 1000 }
    }

    if (lower.match(/\bevery\s+hour\b|\bhourly\b/)) {
      return { time: now + 60 * 60 * 1000, recurring: true, recurringPattern: 'hourly', recurringInterval: 60 * 60 * 1000 }
    }

    if (lower.match(/\btomorrow\b/)) return { time: now + 24 * 60 * 60 * 1000, recurring: false }
    if (lower.match(/\bin\s+30\b/)) return { time: now + 30 * 60 * 1000, recurring: false }
    if (lower.match(/\bin\s+45\b/)) return { time: now + 45 * 60 * 1000, recurring: false }
    if (lower.match(/\bin\s+1\s+hour\b/)) return { time: now + 60 * 60 * 1000, recurring: false }

    return { time: now + 30 * 60 * 1000, recurring: false }
  }

  private parseClockTime(hour: string, minute: string, period: string): number {
    let h = parseInt(hour)
    const m = parseInt(minute)
    if (period.toLowerCase() === 'pm' && h !== 12) h += 12
    if (period.toLowerCase() === 'am' && h === 12) h = 0

    const now = new Date()
    const scheduled = new Date(now)
    scheduled.setHours(h, m, 0, 0)

    if (scheduled.getTime() <= now.getTime()) {
      scheduled.setDate(scheduled.getDate() + 1)
    }

    return scheduled.getTime()
  }

  private async scheduleAlarm(reminder: Reminder): Promise<void> {
    const delayInMinutes = (reminder.time - Date.now()) / 60000

    if (reminder.recurring && reminder.recurringInterval) {
      chrome.alarms.create(`reminder_${reminder.id}`, {
        when: reminder.time,
        periodInMinutes: reminder.recurringInterval / 60000,
      })
    } else {
      chrome.alarms.create(`reminder_${reminder.id}`, {
        when: reminder.time,
      })
    }
    console.log(`Alarm scheduled for reminder ${reminder.id} in ${delayInMinutes.toFixed(1)} minutes`)
  }

  private formatTimeUntil(time: number): string {
    const diff = time - Date.now()
    const minutes = Math.round(diff / 60000)
    const hours = Math.floor(minutes / 60)

    if (minutes < 1) return 'shortly'
    if (minutes < 60) return `in ${minutes} minute${minutes !== 1 ? 's' : ''}`
    if (hours < 24) return `in ${hours} hour${hours !== 1 ? 's' : ''} and ${minutes % 60} minute${minutes % 60 !== 1 ? 's' : ''}`

    const date = new Date(time)
    return `on ${date.toLocaleDateString('en-US', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}`
  }

  private async listReminders(): Promise<AgentResponse> {
    const reminders = await StorageService.getReminders()
    const active = reminders.filter((r) => r.active && r.time > Date.now())

    if (active.length === 0) {
      return {
        success: true,
        message: "You don't have any active reminders. Would you like to set one?",
        cardType: 'reminder',
        cardData: { upcomingReminders: [] },
        agentUsed: 'reminder',
      }
    }

    return {
      success: true,
      message: `You have ${active.length} active reminder${active.length !== 1 ? 's' : ''}.`,
      cardType: 'reminder',
      cardData: { upcomingReminders: active.sort((a, b) => a.time - b.time) },
      agentUsed: 'reminder',
    }
  }

  private async deleteReminder(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const reminders = await StorageService.getReminders()
    const searchTerm = entities.title

    if (searchTerm) {
      const reminder = reminders.find((r) =>
        r.title.toLowerCase().includes(searchTerm.toLowerCase())
      )
      if (reminder) {
        chrome.alarms.clear(`reminder_${reminder.id}`)
        await StorageService.deleteReminder(reminder.id)
        return {
          success: true,
          message: `Reminder "${reminder.title}" has been cancelled.`,
          agentUsed: 'reminder',
        }
      }
    }

    return { success: false, message: "Couldn't find that reminder.", agentUsed: 'reminder' }
  }

  private async getUpcomingReminders(): Promise<Reminder[]> {
    const reminders = await StorageService.getReminders()
    return reminders
      .filter((r) => r.active && r.time > Date.now())
      .sort((a, b) => a.time - b.time)
      .slice(0, 5)
  }

  async handleAlarmFired(alarmName: string): Promise<void> {
    if (!alarmName.startsWith('reminder_')) return

    const reminderId = alarmName.replace('reminder_', '')
    const reminders = await StorageService.getReminders()
    const reminder = reminders.find((r) => r.id === reminderId)

    if (!reminder) return

    await NotificationService.showReminder(reminder.title, reminder.message)

    if (!reminder.recurring) {
      await StorageService.deleteReminder(reminder.id)
    } else {
      await StorageService.saveReminder({ ...reminder, lastTriggered: Date.now() })
    }
  }
}
