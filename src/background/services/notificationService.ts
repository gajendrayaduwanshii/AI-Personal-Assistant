export interface NotificationOptions {
  title: string
  message: string
  iconUrl?: string
  type?: 'basic' | 'image' | 'list' | 'progress'
  buttons?: Array<{ title: string; iconUrl?: string }>
  priority?: number
  requireInteraction?: boolean
  speak?: boolean
}

const extensionAssetPrefix = self.location.pathname.startsWith('/dist/') ? 'dist/' : ''

export const NotificationService = {
  async show(id: string, options: NotificationOptions): Promise<string> {
    return new Promise((resolve) => {
      chrome.notifications.create(id || undefined!, {
        type: options.type || 'basic',
        iconUrl: options.iconUrl || chrome.runtime.getURL(`${extensionAssetPrefix}icons/icon128.png`),
        title: options.title,
        message: options.message,
        buttons: options.buttons,
        priority: options.priority ?? 1,
        requireInteraction: options.requireInteraction ?? false,
      }, (notificationId) => {
        if (options.speak !== false) {
          speakNotification(notificationId, options).catch(() => {})
        }
        resolve(notificationId)
      })
    })
  },

  async showWellness(type: 'water' | 'break' | 'stretch' | 'eye'): Promise<void> {
    const messages: Record<string, { title: string; message: string }> = {
      water: {
        title: '💧 Hydration Reminder',
        message: 'Time to drink a glass of water! Stay hydrated for better focus.',
      },
      break: {
        title: '☕ Break Time',
        message: "You've been working continuously. Take a 5-minute break to recharge.",
      },
      stretch: {
        title: '🧘 Stretch Reminder',
        message: 'Stand up and stretch for 2 minutes. Your body will thank you!',
      },
      eye: {
        title: '👁️ Eye Rest Reminder',
        message: 'Look at something 20 feet away for 20 seconds. 20-20-20 rule!',
      },
    }

    const msg = messages[type]
    await this.show(`wellness_${type}_${Date.now()}`, {
      title: msg.title,
      message: msg.message,
      requireInteraction: false,
    })
  },

  async showReminder(title: string, message: string): Promise<void> {
    await this.show(`reminder_${Date.now()}`, {
      title: `⏰ ${title}`,
      message,
      requireInteraction: true,
    })
  },

  async showFocusSession(type: 'start' | 'end' | 'break', duration?: number): Promise<void> {
    const messages: Record<string, { title: string; message: string }> = {
      start: {
        title: '🎯 Focus Mode Active',
        message: `Focus session started for ${duration} minutes. Stay in the zone!`,
      },
      end: {
        title: '✅ Focus Session Complete',
        message: `Great work! You've completed your ${duration}-minute focus session.`,
      },
      break: {
        title: '⏸️ Break Time',
        message: 'Pomodoro break! Rest for 5 minutes before the next session.',
      },
    }

    const msg = messages[type]
    await this.show(`focus_${type}_${Date.now()}`, {
      title: msg.title,
      message: msg.message,
    })
  },

  async showDailySummary(score: number): Promise<void> {
    await this.show(`summary_${Date.now()}`, {
      title: '📊 Daily Summary Ready',
      message: `Your productivity score today: ${score}%. Tap to view your full report.`,
    })
  },

  clear(id: string): void {
    chrome.notifications.clear(id)
  },
}

async function speakNotification(notificationId: string, options: NotificationOptions): Promise<void> {
  await ensureOffscreenDocument()
  await chrome.runtime.sendMessage({
    type: 'SPEAK_NOTIFICATION',
    payload: {
      notificationId,
      title: options.title,
      message: options.message,
    },
  })
}

async function ensureOffscreenDocument(): Promise<void> {
  const offscreenDocumentPath = `${extensionAssetPrefix}offscreen.html`
  const offscreenUrl = chrome.runtime.getURL(offscreenDocumentPath)
  const runtimeWithContexts = chrome.runtime as typeof chrome.runtime & {
    getContexts?: (query: {
      contextTypes: string[]
      documentUrls: string[]
    }) => Promise<Array<unknown>>
  }
  const chromeWithOffscreen = chrome as typeof chrome & {
    offscreen?: {
      createDocument: (options: {
        url: string
        reasons: string[]
        justification: string
      }) => Promise<void>
    }
  }

  const existing = await runtimeWithContexts.getContexts?.({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [offscreenUrl],
  })
  if (existing?.length) return

  await chromeWithOffscreen.offscreen?.createDocument({
    url: offscreenDocumentPath,
    reasons: ['AUDIO_PLAYBACK'],
    justification: 'Read AI Personal Assistant reminders and wellness notifications aloud.',
  })
}
