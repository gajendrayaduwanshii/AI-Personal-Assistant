import type { AgentResponse, FocusSession } from '../../types'
import { StorageService } from '../services/storageService'
import { NotificationService } from '../services/notificationService'
import type { UserSettings } from '../../types'

export class FocusAgent {
  private settings: UserSettings

  constructor(settings: UserSettings) {
    this.settings = settings
  }

  async execute(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const subAction = this.detectSubAction(userMessage)

    switch (subAction) {
      case 'start':
        return this.startFocus(userMessage, entities)
      case 'stop':
        return this.stopFocus()
      case 'pause':
        return this.pauseFocus()
      case 'resume':
        return this.resumeFocus()
      case 'status':
        return this.getFocusStatus()
      default:
        return this.startFocus(userMessage, entities)
    }
  }

  private detectSubAction(message: string): string {
    const lower = message.toLowerCase()
    if (lower.match(/\b(stop|end|cancel|quit)\b/)) return 'stop'
    if (lower.match(/\b(pause|hold)\b/)) return 'pause'
    if (lower.match(/\b(resume|continue|unpause)\b/)) return 'resume'
    if (lower.match(/\b(status|how|current|check)\b/)) return 'status'
    return 'start'
  }

  private async startFocus(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const existing = await StorageService.getCurrentFocusSession()
    if (existing && existing.status === 'running') {
      return {
        success: false,
        message: 'A focus session is already running. Say "pause focus" or "stop focus" first.',
        cardType: 'focus',
        cardData: { session: existing },
        agentUsed: 'focus',
      }
    }

    let duration = 25
    if (entities.duration) {
      duration = parseInt(entities.duration)
    } else {
      const durationMatch = userMessage.match(/(\d+)\s*(?:minute|min|mins|m)/i)
      if (durationMatch) duration = parseInt(durationMatch[1])
      else if (userMessage.match(/\b(pomodoro|25)\b/i)) duration = 25
      else if (userMessage.match(/\b45\b/)) duration = 45
      else if (userMessage.match(/\b60|1\s*hour\b/i)) duration = 60
      else if (userMessage.match(/\b90\b/)) duration = 90
    }

    const session: FocusSession = {
      id: `focus_${Date.now()}`,
      duration: duration * 60 * 1000,
      startTime: Date.now(),
      status: 'running',
      type: duration === 25 ? 'pomodoro' : 'custom',
      completedCycles: 0,
    }

    await StorageService.saveCurrentFocusSession(session)

    chrome.alarms.create(`focus_end_${session.id}`, {
      when: Date.now() + session.duration,
    })

    if (this.settings.focusNotifications) {
      await NotificationService.showFocusSession('start', duration)
    }

    return {
      success: true,
      message: `Focus mode activated! Your ${duration}-minute session has started. I'll notify you when it's complete. Stay focused, ${this.settings.name}!`,
      cardType: 'focus',
      cardData: {
        session,
        message: `${duration} minute focus session started`,
        remainingTime: duration * 60 * 1000,
      },
      agentUsed: 'focus',
    }
  }

  private async stopFocus(): Promise<AgentResponse> {
    const session = await StorageService.getCurrentFocusSession()

    if (!session) {
      return {
        success: false,
        message: 'No active focus session found.',
        agentUsed: 'focus',
      }
    }

    const elapsed = Date.now() - session.startTime
    const completedSession: FocusSession = {
      ...session,
      endTime: Date.now(),
      status: 'stopped',
    }

    chrome.alarms.clear(`focus_end_${session.id}`)
    await StorageService.saveFocusSession(completedSession)
    await StorageService.saveCurrentFocusSession(null)

    const elapsedMinutes = Math.round(elapsed / 60000)

    return {
      success: true,
      message: `Focus session stopped. You focused for ${elapsedMinutes} minute${elapsedMinutes !== 1 ? 's' : ''}. Great effort!`,
      cardType: 'focus',
      cardData: { session: completedSession },
      agentUsed: 'focus',
    }
  }

  private async pauseFocus(): Promise<AgentResponse> {
    const session = await StorageService.getCurrentFocusSession()

    if (!session || session.status !== 'running') {
      return { success: false, message: 'No running focus session to pause.', agentUsed: 'focus' }
    }

    const updated: FocusSession = { ...session, status: 'paused' }
    chrome.alarms.clear(`focus_end_${session.id}`)
    await StorageService.saveCurrentFocusSession(updated)

    return {
      success: true,
      message: 'Focus session paused. Say "resume focus" when you are ready to continue.',
      cardType: 'focus',
      cardData: { session: updated },
      agentUsed: 'focus',
    }
  }

  private async resumeFocus(): Promise<AgentResponse> {
    const session = await StorageService.getCurrentFocusSession()

    if (!session || session.status !== 'paused') {
      return { success: false, message: 'No paused focus session to resume.', agentUsed: 'focus' }
    }

    const elapsed = session.endTime ? session.endTime - session.startTime : 0
    const remaining = session.duration - elapsed

    const updated: FocusSession = {
      ...session,
      startTime: Date.now() - elapsed,
      status: 'running',
      endTime: undefined,
    }

    chrome.alarms.create(`focus_end_${session.id}`, {
      when: Date.now() + remaining,
    })

    await StorageService.saveCurrentFocusSession(updated)

    return {
      success: true,
      message: `Focus session resumed! ${Math.round(remaining / 60000)} minutes remaining.`,
      cardType: 'focus',
      cardData: { session: updated, remainingTime: remaining },
      agentUsed: 'focus',
    }
  }

  private async getFocusStatus(): Promise<AgentResponse> {
    const session = await StorageService.getCurrentFocusSession()
    const sessions = await StorageService.getFocusSessions()
    const today = new Date().toISOString().split('T')[0]
    const todaySessions = sessions.filter((s) => {
      return new Date(s.startTime).toISOString().split('T')[0] === today
    })

    if (!session) {
      return {
        success: true,
        message: todaySessions.length > 0
          ? `No active focus session. Today you've completed ${todaySessions.length} focus session${todaySessions.length !== 1 ? 's' : ''}.`
          : "No active focus session. Say 'start focus mode' to begin!",
        cardType: 'focus',
        cardData: { session: null, todayStats: { count: todaySessions.length, totalTime: todaySessions.reduce((s, f) => s + (f.endTime ? f.endTime - f.startTime : 0), 0) } },
        agentUsed: 'focus',
      }
    }

    const elapsed = Date.now() - session.startTime
    const remaining = Math.max(0, session.duration - elapsed)

    return {
      success: true,
      message: `Focus session is ${session.status}. ${Math.round(remaining / 60000)} minutes remaining.`,
      cardType: 'focus',
      cardData: { session, remainingTime: remaining },
      agentUsed: 'focus',
    }
  }

  async handleFocusAlarm(alarmName: string): Promise<void> {
    if (!alarmName.startsWith('focus_end_')) return

    const session = await StorageService.getCurrentFocusSession()
    if (!session) return

    const completedSession: FocusSession = {
      ...session,
      endTime: Date.now(),
      status: 'completed',
      completedCycles: session.completedCycles + 1,
    }

    await StorageService.saveFocusSession(completedSession)
    await StorageService.saveCurrentFocusSession(null)

    const durationMinutes = Math.round(session.duration / 60000)
    await NotificationService.showFocusSession('end', durationMinutes)
  }
}
