import type { AgentResponse, DailySummary } from '../../types'
import { StorageService } from '../services/storageService'
import { AIService } from '../services/aiService'
import { ActivityTracker } from '../services/activityTracker'
import { NotificationService } from '../services/notificationService'
import type { UserSettings } from '../../types'

export class SummaryAgent {
  private ai: AIService
  private settings: UserSettings

  constructor(ai: AIService, settings: UserSettings) {
    this.ai = ai
    this.settings = settings
  }

  async execute(): Promise<AgentResponse> {
    const today = new Date().toISOString().split('T')[0]
    const summary = await this.generateDailySummary(today)

    return {
      success: true,
      message: this.formatSummaryMessage(summary),
      cardType: 'summary',
      cardData: summary,
      agentUsed: 'summary',
    }
  }

  async generateDailySummary(date: string): Promise<DailySummary> {
    const stats = await ActivityTracker.getTodayStats()
    const todos = await StorageService.getTodos()
    const notes = await StorageService.getNotes()
    const reminders = await StorageService.getReminders()
    const wellness = await StorageService.getWellnessData()
    const focusSessions = await StorageService.getFocusSessions()

    const todayTodos = todos.filter((t) => {
      const created = new Date(t.createdAt).toISOString().split('T')[0]
      return created === date || (t.completedAt && new Date(t.completedAt).toISOString().split('T')[0] === date)
    })

    const completedTodos = todayTodos.filter((t) => t.completed)

    const todayFocus = focusSessions.filter((s) => {
      return new Date(s.startTime).toISOString().split('T')[0] === date && s.status === 'completed'
    })

    const totalFocusTime = todayFocus.reduce((sum, s) => sum + (s.endTime ? s.endTime - s.startTime : 0), 0)

    const todayNotes = notes.filter((n) => {
      return new Date(n.createdAt).toISOString().split('T')[0] === date
    })

    const workDuration = Date.now() - wellness.workStartTime
    const wellnessScore = this.calculateWellnessScore(workDuration, wellness)

    const insights = await this.generateInsights({
      productivityScore: stats.productivityScore,
      focusSessions: todayFocus.length,
      completedTasks: completedTodos.length,
      totalTasks: todayTodos.length,
      wellnessScore,
    })

    const summary: DailySummary = {
      date,
      productivityScore: stats.productivityScore,
      focusedWork: totalFocusTime,
      breaksCount: wellness.waterReminders + wellness.stretchReminders,
      tasksCompleted: completedTodos.length,
      tasksTotal: todayTodos.length,
      topSite: stats.topSites[0]?.domain || 'N/A',
      totalBrowsingTime: stats.totalTime,
      wellnessScore,
      notesCreated: todayNotes.length,
      remindersCompleted: reminders.filter((r) => r.lastTriggered && new Date(r.lastTriggered).toISOString().split('T')[0] === date).length,
      insights,
    }

    await StorageService.saveDailySummary(summary)
    return summary
  }

  private calculateWellnessScore(workDuration: number, wellness: ReturnType<typeof Object.create>): number {
    const workHours = workDuration / 3600000
    let score = 100

    if (workHours > 10) score -= 30
    else if (workHours > 8) score -= 15

    if (wellness.waterReminders < 3) score -= 10
    if (wellness.stretchReminders < 2) score -= 10

    return Math.max(0, Math.min(100, score))
  }

  private async generateInsights(data: {
    productivityScore: number
    focusSessions: number
    completedTasks: number
    totalTasks: number
    wellnessScore: number
  }): Promise<string[]> {
    try {
      const prompt = `Generate 3 short, actionable insights for a user's daily productivity report. Be encouraging and specific.

Data:
- Productivity Score: ${data.productivityScore}%
- Focus Sessions: ${data.focusSessions}
- Tasks: ${data.completedTasks}/${data.totalTasks} completed
- Wellness Score: ${data.wellnessScore}%

Return a JSON array of 3 insight strings, each under 80 characters. No markdown, just clean JSON array.`

      const response = await this.ai.complete(
        [{ role: 'user', content: prompt }],
        undefined,
        256
      )

      const insights = JSON.parse(response.content.replace(/```json\n?|\n?```/g, '').trim())
      return Array.isArray(insights) ? insights : this.getDefaultInsights(data)
    } catch {
      return this.getDefaultInsights(data)
    }
  }

  private getDefaultInsights(data: { productivityScore: number; focusSessions: number; completedTasks: number }): string[] {
    const insights: string[] = []

    if (data.productivityScore >= 80) {
      insights.push('Outstanding productivity today! Keep up the excellent work.')
    } else if (data.productivityScore >= 60) {
      insights.push('Good productivity. Try reducing time on distraction sites tomorrow.')
    } else {
      insights.push('Consider using focus mode to boost productivity tomorrow.')
    }

    if (data.focusSessions >= 3) {
      insights.push(`Great deep work! ${data.focusSessions} focus sessions completed.`)
    } else {
      insights.push('Try scheduling more focused work sessions for better flow.')
    }

    if (data.completedTasks > 0) {
      insights.push(`You completed ${data.completedTasks} task${data.completedTasks !== 1 ? 's' : ''} today!`)
    } else {
      insights.push('Add tasks to your list to better track your accomplishments.')
    }

    return insights
  }

  private formatSummaryMessage(summary: DailySummary): string {
    const focusHours = (summary.focusedWork / 3600000).toFixed(1)
    const browseHours = (summary.totalBrowsingTime / 3600000).toFixed(1)

    return `Here's your daily summary, ${this.settings.name}! Productivity: ${summary.productivityScore}%, Focus time: ${focusHours}h, Tasks completed: ${summary.tasksCompleted}/${summary.tasksTotal}, Browsing: ${browseHours}h, Wellness: ${summary.wellnessScore}%.`
  }

  async generateAndScheduleEndOfDay(): Promise<void> {
    const today = new Date().toISOString().split('T')[0]
    const summary = await this.generateDailySummary(today)
    await NotificationService.showDailySummary(summary.productivityScore)
  }
}
