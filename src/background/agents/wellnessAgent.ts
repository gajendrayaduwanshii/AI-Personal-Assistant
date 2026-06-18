import type { AgentResponse } from '../../types'
import { StorageService } from '../services/storageService'
import { NotificationService } from '../services/notificationService'
import type { UserSettings } from '../../types'

export class WellnessAgent {
  private settings: UserSettings

  constructor(settings: UserSettings) {
    this.settings = settings
  }

  async execute(userMessage: string): Promise<AgentResponse> {
    const wellness = await StorageService.getWellnessData()
    const workDuration = Date.now() - wellness.workStartTime
    const timeSinceBreak = Date.now() - wellness.lastBreak

    const workMinutes = Math.round(workDuration / 60000)
    const breakMinutes = Math.round(timeSinceBreak / 60000)

    const wellnessScore = this.calculateWellnessScore(workMinutes, breakMinutes, wellness)

    return {
      success: true,
      message: this.generateWellnessMessage(workMinutes, breakMinutes, wellnessScore),
      cardType: 'wellness',
      cardData: {
        workDuration: workMinutes,
        timeSinceBreak: breakMinutes,
        wellnessScore,
        waterReminders: wellness.waterReminders,
        stretchReminders: wellness.stretchReminders,
        recommendations: this.getRecommendations(workMinutes, breakMinutes),
      },
      agentUsed: 'wellness',
    }
  }

  private calculateWellnessScore(workMinutes: number, breakMinutes: number, wellness: ReturnType<typeof Object.create>): number {
    let score = 100

    if (workMinutes > 120) score -= 20
    else if (workMinutes > 90) score -= 10

    if (breakMinutes > 120) score -= 30
    else if (breakMinutes > 90) score -= 15

    score -= Math.max(0, (wellness.waterReminders - 3) * 5)

    return Math.max(0, Math.min(100, score))
  }

  private generateWellnessMessage(workMinutes: number, breakMinutes: number, score: number): string {
    const name = this.settings.name || 'User'
    const isHinglish = this.settings.language === 'hi' || this.settings.language === 'hinglish'

    if (workMinutes > 120) {
      return isHinglish
        ? `${name}, aapne ${workMinutes} minute se lagaatar kaam kiya! Abhi 5-10 minute ka break lo, aankhon ko rest do aur thoda paani piyo. 🧘`
        : `${name}, you've been working for ${workMinutes} minutes straight! Please take a 5-10 minute break, rest your eyes, and drink some water.`
    }

    if (breakMinutes > 90) {
      return isHinglish
        ? `${name}, ${breakMinutes} minute ho gaye bina break ke. Thoda rest karo, body ko bhi zaroorat hai! 💆`
        : `${name}, it's been ${breakMinutes} minutes since your last break. Consider taking a short break.`
    }

    if (score >= 80) {
      return isHinglish
        ? `${name}, aapki wellness achhi hai! ${workMinutes} minute kaam kiya aur breaks bhi le rahe ho. Aise hi chalte raho! 💪`
        : `${name}, your wellness looks good! ${workMinutes} minutes of work with regular breaks. Keep it up!`
    }

    return isHinglish
      ? `${name}, aaj ${workMinutes} minute kaam kiya. Wellness score: ${score}%. Khayaal rakhna apna! 💚`
      : `${name}, ${workMinutes} minutes of work today. Wellness score: ${score}%.`
  }

  private getRecommendations(workMinutes: number, breakMinutes: number): string[] {
    const recs: string[] = []

    if (workMinutes > 90) recs.push('Take a 5-10 minute break')
    if (breakMinutes > 60) recs.push('Get up and move around')
    recs.push('Drink a glass of water')
    recs.push('Practice the 20-20-20 rule for eye health')
    if (workMinutes > 60) recs.push('Do some light stretching')

    return recs.slice(0, 3)
  }

  async checkAndSendWellnessReminders(): Promise<string | null> {
    if (!this.settings.wellnessEnabled) return null

    const wellness = await StorageService.getWellnessData()
    const now = Date.now()
    const timeSinceBreak = (now - wellness.lastBreak) / 60000
    const breakInterval = this.settings.breakInterval

    if (timeSinceBreak >= breakInterval) {
      await NotificationService.showWellness('break')
      await StorageService.saveWellnessData({ lastBreak: now })
      return this.buildBreakMessage(Math.round(timeSinceBreak))
    }

    return null
  }

  async setupWellnessAlarms(): Promise<void> {
    const settings = this.settings

    chrome.alarms.create('wellness_check', { periodInMinutes: 5 })
    chrome.alarms.create('water_reminder', { periodInMinutes: settings.waterReminderInterval })
    chrome.alarms.create('eye_reminder', { periodInMinutes: 20 })
    chrome.alarms.create('long_work_check', { periodInMinutes: 30 })

    await StorageService.saveWellnessData({ workStartTime: Date.now() })
  }

  async handleWellnessAlarm(alarmName: string): Promise<string | null> {
    const name = this.settings.name || 'User'
    const isHinglish = this.settings.language === 'hi' || this.settings.language === 'hinglish'

    switch (alarmName) {
      case 'water_reminder': {
        await NotificationService.showWellness('water')
        await StorageService.saveWellnessData({
          waterReminders: (await StorageService.getWellnessData()).waterReminders + 1,
        })
        return pickRandom(isHinglish ? [
          `${name}, paani piya kya? Ek glass paani abhi piyo, dimag aur aankhein fresh rahenge! 💧`,
          `Hey ${name}! Hydration time — ek glass paani peena mat bhulo. 💧`,
          `${name}, body ko paani chahiye! Abhi ek glass lo. 💧`,
        ] : [
          `${name}, time for a glass of water! Stay hydrated for better focus. 💧`,
          `Hydration check, ${name}. Drink some water now! 💧`,
        ])
      }

      case 'eye_reminder': {
        await NotificationService.showWellness('eye')
        await StorageService.saveWellnessData({
          eyeReminders: (await StorageService.getWellnessData()).eyeReminders + 1,
        })
        return pickRandom(isHinglish ? [
          `${name}, aankhon ko rest do! 20-20-20 rule: 20 second ke liye 20 feet door dekho. 👁️`,
          `${name}, screen se thodi der door dekho — aankhein bhi break maangti hain! 👁️`,
        ] : [
          `${name}, eye break time! Look 20 feet away for 20 seconds. 20-20-20 rule! 👁️`,
          `${name}, rest your eyes — look away from the screen for a moment. 👁️`,
        ])
      }

      case 'long_work_check': {
        return this.checkLongWorkSession(name, isHinglish)
      }

      case 'wellness_check': {
        return this.checkAndSendWellnessReminders()
      }

      default:
        return null
    }
  }

  private async checkLongWorkSession(name: string, isHinglish: boolean): Promise<string | null> {
    const wellness = await StorageService.getWellnessData()
    const workMinutes = Math.round((Date.now() - wellness.workStartTime) / 60000)
    const timeSinceBreak = Math.round((Date.now() - wellness.lastBreak) / 60000)

    // Trigger at 2-hour, 3-hour, 4-hour milestones (within 30-min check window)
    const milestones = [120, 180, 240, 300]
    const hitMilestone = milestones.find(
      (m) => workMinutes >= m && workMinutes < m + 30 && timeSinceBreak >= m
    )

    if (!hitMilestone) return null

    await NotificationService.showWellness('break')
    await StorageService.saveWellnessData({ lastBreak: Date.now() })

    const hours = Math.floor(hitMilestone / 60)
    return pickRandom(isHinglish ? [
      `${name}, ${hours} ghante ho gaye hain lagaatar kaam karte karte! Aankhon ko rest do, uthke thoda stretch karo. 🧘`,
      `Arre ${name}! ${hours} ghante bina break ke — abhi 5-10 minute ka break lo. Paani bhi piyo! 💧👁️`,
      `${name}, ${hours} hour ho gaye! Body aur aankhen dono ko break chahiye. Zara uthke chalte hain. 🏃`,
    ] : [
      `${name}, you've been working for ${hours} hour${hours > 1 ? 's' : ''}! Please take a break and rest your eyes. 👁️`,
      `${name}, ${hours}h work session! Step away, stretch, and rest your eyes for a few minutes. 🧘`,
    ])
  }

  private buildBreakMessage(minutesSinceBreak: number): string {
    const name = this.settings.name || 'User'
    const isHinglish = this.settings.language === 'hi' || this.settings.language === 'hinglish'
    return isHinglish
      ? `${name}, ${minutesSinceBreak} minute ho gaye bina break ke. Thoda rest karo! ☕`
      : `${name}, you've been at it for ${minutesSinceBreak} minutes. Time for a short break! ☕`
  }
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]
}
