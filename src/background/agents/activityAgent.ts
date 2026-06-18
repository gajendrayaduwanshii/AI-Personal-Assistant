import type { AgentResponse } from '../../types'
import { StorageService } from '../services/storageService'
import { ActivityTracker } from '../services/activityTracker'
import type { UserSettings } from '../../types'

export class ActivityAgent {
  private settings: UserSettings

  constructor(settings: UserSettings) {
    this.settings = settings
  }

  async execute(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    const today = new Date().toISOString().split('T')[0]
    const daily = await StorageService.getDailyActivity(today)
    const stats = await ActivityTracker.getTodayStats()

    if (!daily && stats.totalTime === 0) {
      return {
        success: true,
        message: "I haven't tracked any browser activity yet today. Start browsing and I'll analyze your productivity patterns!",
        cardType: 'analytics',
        cardData: { empty: true },
        agentUsed: 'activity',
      }
    }

    const topSite = stats.topSites[0]
    const focusSessions = await StorageService.getFocusSessions()
    const todayFocus = focusSessions.filter((s) => {
      return new Date(s.startTime).toISOString().split('T')[0] === today && s.status === 'completed'
    })

    const totalFocusTime = todayFocus.reduce((sum, s) => sum + (s.endTime ? s.endTime - s.startTime : 0), 0)

    return {
      success: true,
      message: this.generateActivityMessage(stats, topSite?.domain, totalFocusTime),
      cardType: 'analytics',
      cardData: {
        productivityScore: stats.productivityScore,
        totalTime: stats.totalTime,
        productiveTime: stats.productiveTime,
        distractionTime: stats.distractionTime,
        topSites: stats.topSites.slice(0, 8),
        focusSessions: todayFocus.length,
        totalFocusTime,
        date: today,
      },
      agentUsed: 'activity',
    }
  }

  private generateActivityMessage(
    stats: { productivityScore: number; totalTime: number; productiveTime: number; topSites: Array<{ domain: string }> },
    topSite: string | undefined,
    focusTime: number
  ): string {
    const totalHours = (stats.totalTime / 3600000).toFixed(1)
    const productiveHours = (stats.productiveTime / 3600000).toFixed(1)
    const score = stats.productivityScore

    let message = `Today's activity: ${totalHours}h total browsing time, ${productiveHours}h productive.`

    if (score >= 80) {
      message += ` Excellent productivity score of ${score}%! `
    } else if (score >= 60) {
      message += ` Good productivity score of ${score}%. `
    } else {
      message += ` Productivity score: ${score}%. Consider reducing distractions. `
    }

    if (topSite) message += `Most used: ${topSite}.`
    if (focusTime > 0) message += ` Focus time: ${(focusTime / 3600000).toFixed(1)}h.`

    return message
  }
}
