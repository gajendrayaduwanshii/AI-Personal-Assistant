import type { ActivityData, DailyActivity } from '../../types'
import { StorageService } from './storageService'

const PRODUCTIVITY_SITES: Record<string, { category: 'productive' | 'neutral' | 'distraction'; score: number }> = {
  'github.com': { category: 'productive', score: 95 },
  'gitlab.com': { category: 'productive', score: 95 },
  'stackoverflow.com': { category: 'productive', score: 90 },
  'docs.google.com': { category: 'productive', score: 90 },
  'notion.so': { category: 'productive', score: 88 },
  'linear.app': { category: 'productive', score: 88 },
  'jira.atlassian.com': { category: 'productive', score: 85 },
  'figma.com': { category: 'productive', score: 85 },
  'vercel.com': { category: 'productive', score: 85 },
  'claude.ai': { category: 'productive', score: 90 },
  'chatgpt.com': { category: 'productive', score: 85 },
  'openai.com': { category: 'productive', score: 85 },
  'developer.mozilla.org': { category: 'productive', score: 95 },
  'npmjs.com': { category: 'productive', score: 88 },
  'mail.google.com': { category: 'productive', score: 70 },
  'outlook.com': { category: 'productive', score: 70 },
  'calendar.google.com': { category: 'productive', score: 80 },
  'meet.google.com': { category: 'productive', score: 75 },
  'zoom.us': { category: 'productive', score: 75 },
  'slack.com': { category: 'neutral', score: 60 },
  'discord.com': { category: 'neutral', score: 50 },
  'google.com': { category: 'neutral', score: 55 },
  'wikipedia.org': { category: 'neutral', score: 65 },
  'medium.com': { category: 'neutral', score: 65 },
  'reddit.com': { category: 'distraction', score: 25 },
  'youtube.com': { category: 'distraction', score: 20 },
  'twitter.com': { category: 'distraction', score: 20 },
  'x.com': { category: 'distraction', score: 20 },
  'facebook.com': { category: 'distraction', score: 15 },
  'instagram.com': { category: 'distraction', score: 15 },
  'tiktok.com': { category: 'distraction', score: 10 },
  'netflix.com': { category: 'distraction', score: 10 },
  'twitch.tv': { category: 'distraction', score: 10 },
}

interface ActiveTabInfo {
  domain: string
  title: string
  url: string
  startTime: number
}

let currentActiveTab: ActiveTabInfo | null = null

export function extractDomain(url: string): string {
  try {
    const urlObj = new URL(url)
    return urlObj.hostname.replace('www.', '')
  } catch {
    return url
  }
}

export function getSiteInfo(domain: string) {
  for (const [key, value] of Object.entries(PRODUCTIVITY_SITES)) {
    if (domain.includes(key) || key.includes(domain)) {
      return value
    }
  }
  return { category: 'neutral' as const, score: 50 }
}

export const ActivityTracker = {
  async onTabActivated(tabId: number): Promise<void> {
    await this.saveCurrentTab()

    try {
      const tab = await chrome.tabs.get(tabId)
      if (tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
        const domain = extractDomain(tab.url)
        currentActiveTab = {
          domain,
          title: tab.title || domain,
          url: tab.url,
          startTime: Date.now(),
        }
      } else {
        currentActiveTab = null
      }
    } catch {
      currentActiveTab = null
    }
  },

  async onTabUpdated(tabId: number, url?: string, title?: string): Promise<void> {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (activeTab?.id !== tabId) return

      await this.saveCurrentTab()

      if (url && !url.startsWith('chrome://')) {
        const domain = extractDomain(url)
        currentActiveTab = {
          domain,
          title: title || domain,
          url,
          startTime: Date.now(),
        }
      }
    } catch {
      // Tab may have been closed
    }
  },

  async saveCurrentTab(): Promise<void> {
    if (!currentActiveTab) return

    const timeSpent = Date.now() - currentActiveTab.startTime
    if (timeSpent < 3000) return // Ignore tabs viewed for less than 3 seconds

    const { domain, title, url } = currentActiveTab
    const siteInfo = getSiteInfo(domain)
    const today = new Date().toISOString().split('T')[0]

    const existing = await StorageService.getActivityData()
    const todayData = existing.filter((a) => a.date === today)
    const siteRecord = todayData.find((a) => a.domain === domain)

    if (siteRecord) {
      siteRecord.timeSpent += timeSpent
      siteRecord.visits += 1
    } else {
      todayData.push({
        domain,
        title,
        url,
        timeSpent,
        category: siteInfo.category,
        productivityScore: siteInfo.score,
        date: today,
        visits: 1,
      })
    }

    const otherDays = existing.filter((a) => a.date !== today)
    await StorageService.saveActivityData([...otherDays, ...todayData])

    await this.updateDailyActivity(today)
  },

  async updateDailyActivity(date: string): Promise<void> {
    const activityData = await StorageService.getActivityData()
    const todayData = activityData.filter((a) => a.date === date)

    const totalTime = todayData.reduce((sum, a) => sum + a.timeSpent, 0)
    const productiveTime = todayData
      .filter((a) => a.category === 'productive')
      .reduce((sum, a) => sum + a.timeSpent, 0)
    const distractionTime = todayData
      .filter((a) => a.category === 'distraction')
      .reduce((sum, a) => sum + a.timeSpent, 0)

    const productivityScore = totalTime > 0
      ? Math.round(
          todayData.reduce((sum, a) => sum + a.productivityScore * a.timeSpent, 0) / totalTime
        )
      : 0

    const topSites = todayData
      .sort((a, b) => b.timeSpent - a.timeSpent)
      .slice(0, 10)

    const existing = await StorageService.getDailyActivity(date)
    const sessions = await StorageService.getFocusSessions()
    const todaySessions = sessions.filter((s) => {
      const sessionDate = new Date(s.startTime).toISOString().split('T')[0]
      return sessionDate === date
    })

    await StorageService.saveDailyActivity({
      date,
      totalTime,
      productiveTime,
      distractionTime,
      productivityScore,
      topSites,
      focusSessions: todaySessions,
      breaksCount: existing?.breaksCount ?? 0,
      workDuration: totalTime,
    })
  },

  async getTodayStats(): Promise<{
    totalTime: number
    productiveTime: number
    distractionTime: number
    productivityScore: number
    topSites: ActivityData[]
  }> {
    const today = new Date().toISOString().split('T')[0]
    const daily = await StorageService.getDailyActivity(today)

    if (!daily) {
      return {
        totalTime: 0,
        productiveTime: 0,
        distractionTime: 0,
        productivityScore: 0,
        topSites: [],
      }
    }

    return {
      totalTime: daily.totalTime,
      productiveTime: daily.productiveTime,
      distractionTime: daily.distractionTime,
      productivityScore: daily.productivityScore,
      topSites: daily.topSites,
    }
  },
}
