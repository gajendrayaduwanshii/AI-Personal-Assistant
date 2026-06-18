import { StorageService } from './services/storageService'
import { ActivityTracker } from './services/activityTracker'
import { MasterAgent } from './agents/masterAgent'
import { ReminderAgent } from './agents/reminderAgent'
import { FocusAgent } from './agents/focusAgent'
import { WellnessAgent } from './agents/wellnessAgent'
import { SummaryAgent } from './agents/summaryAgent'
import { AIService } from './services/aiService'
import { IdleDetector } from './services/idleDetector'
import { NotificationService } from './services/notificationService'

// Handle extension installation
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    console.log('AI Personal Assistant installed')
    await setupInitialState()
    chrome.sidePanel.open({ windowId: (await chrome.windows.getCurrent()).id! })
  } else if (details.reason === 'update') {
    console.log('AI Personal Assistant updated')
  }
})

// Handle messages from content scripts and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender, sendResponse)
  return true // Keep message channel open for async responses
})

// Handle tab activation
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  await ActivityTracker.onTabActivated(activeInfo.tabId)
})

// Handle tab updates
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    await ActivityTracker.onTabUpdated(tabId, tab.url, tab.title)
  }
})

// Handle alarms
chrome.alarms.onAlarm.addListener(async (alarm) => {
  await handleAlarm(alarm.name)
})

// Handle notification clicks
chrome.notifications.onClicked.addListener((notificationId) => {
  chrome.runtime.sendMessage({ type: 'NOTIFICATION_CLICKED', payload: { notificationId } })
  chrome.sidePanel.open({ windowId: undefined! }).catch(() => {})
})

chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  chrome.notifications.clear(notificationId)
})

// Browser action click - open side panel
chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ windowId: tab.windowId })
})

async function setupInitialState(): Promise<void> {
  const settings = await StorageService.getSettings()
  const wellness = new WellnessAgent(settings)
  await wellness.setupWellnessAlarms()
  await IdleDetector.initialize()

  // Daily summary at 6 PM
  chrome.alarms.create('daily_summary', { periodInMinutes: 60 })
  // Activity save every 5 minutes
  chrome.alarms.create('save_activity', { periodInMinutes: 5 })
  if (settings.proactiveChatEnabled) {
    chrome.alarms.create('proactive_checkin', {
      periodInMinutes: settings.proactiveChatInterval || 45,
    })
  }
}

async function handleMessage(
  message: { type: string; payload?: Record<string, unknown> },
  sender: chrome.runtime.MessageSender,
  sendResponse: (response: unknown) => void
): Promise<void> {
  try {
    const settings = await StorageService.getSettings()

    switch (message.type) {
      case 'CHAT_MESSAGE': {
        const agent = new MasterAgent(settings)
        const response = await agent.process(message.payload?.message as string)
        await saveToConversationHistory(
          message.payload?.message as string,
          response.message
        )
        sendResponse({ success: true, data: response })
        break
      }

      case 'GET_GREETING': {
        const agent = new MasterAgent(settings)
        const greeting = await agent.generateGreeting()
        sendResponse({ success: true, data: greeting })
        break
      }

      case 'GET_TODOS': {
        const todos = await StorageService.getTodos()
        sendResponse({ success: true, data: todos })
        break
      }

      case 'SAVE_TODO': {
        await StorageService.saveTodo(message.payload?.todo as never)
        sendResponse({ success: true })
        break
      }

      case 'UPDATE_TODO': {
        await StorageService.updateTodo(
          message.payload?.id as string,
          message.payload?.updates as never
        )
        sendResponse({ success: true })
        break
      }

      case 'DELETE_TODO': {
        await StorageService.deleteTodo(message.payload?.id as string)
        sendResponse({ success: true })
        break
      }

      case 'GET_NOTES': {
        const notes = await StorageService.getNotes()
        sendResponse({ success: true, data: notes })
        break
      }

      case 'SAVE_NOTE': {
        await StorageService.saveNote(message.payload?.note as never)
        sendResponse({ success: true })
        break
      }

      case 'DELETE_NOTE': {
        await StorageService.deleteNote(message.payload?.id as string)
        sendResponse({ success: true })
        break
      }

      case 'GET_REMINDERS': {
        const reminders = await StorageService.getReminders()
        sendResponse({ success: true, data: reminders })
        break
      }

      case 'GET_ACTIVITY': {
        const stats = await ActivityTracker.getTodayStats()
        sendResponse({ success: true, data: stats })
        break
      }

      case 'GET_FOCUS_SESSION': {
        const session = await StorageService.getCurrentFocusSession()
        sendResponse({ success: true, data: session })
        break
      }

      case 'GET_SETTINGS': {
        sendResponse({ success: true, data: settings })
        break
      }

      case 'SAVE_SETTINGS': {
        await StorageService.saveSettings(message.payload?.settings as never)
        const nextSettings = await StorageService.getSettings()
        chrome.alarms.clear('proactive_checkin')
        if (nextSettings.proactiveChatEnabled) {
          chrome.alarms.create('proactive_checkin', {
            periodInMinutes: nextSettings.proactiveChatInterval || 45,
          })
        }
        sendResponse({ success: true })
        break
      }

      case 'TOGGLE_EXTENSION': {
        const enabled = Boolean(message.payload?.enabled)
        await StorageService.saveSettings({ extensionEnabled: enabled } as never)
        // Forward to all tabs so content scripts can show/hide
        const tabs = await chrome.tabs.query({})
        tabs.forEach(tab => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_EXTENSION', payload: { enabled } }).catch(() => {})
          }
        })
        sendResponse({ success: true })
        break
      }

      case 'GET_DAILY_SUMMARY': {
        const ai = new AIService(settings)
        const summaryAgent = new SummaryAgent(ai, settings)
        const date = message.payload?.date as string || new Date().toISOString().split('T')[0]
        const summary = await summaryAgent.generateDailySummary(date)
        sendResponse({ success: true, data: summary })
        break
      }

        case 'GET_IDLE_STATS': {
        const stats = IdleDetector.getCurrentStats()
        sendResponse({ success: true, data: stats })
        break
      }

      case 'GET_CONVERSATION': {
        const history = await StorageService.getConversationHistory()
        sendResponse({ success: true, data: history })
        break
      }

      case 'CLEAR_CONVERSATION': {
        await StorageService.saveConversationHistory({
          messages: [],
          sessionId: `session_${Date.now()}`,
          startTime: Date.now(),
        })
        sendResponse({ success: true })
        break
      }

      // TTS relay — content scripts can't call chrome.tts directly, so they send here
      case 'TTS_SPEAK': {
        const { text, lang, rate, pitch, voiceName: vName, requestId } = (message.payload || {}) as {
          text: string; lang: string; rate: number; pitch: number; voiceName?: string; requestId: string
        }
        const tabId = sender.tab?.id
        chrome.tts.stop()
        const safeText = String(text || '').slice(0, 500)
        const ttsOpts: chrome.tts.SpeakOptions = {
          lang: lang || 'en-IN',
          rate: Math.min(Math.max(Number(rate) || 0.9, 0.1), 3.0),
          pitch: Math.min(Math.max(Number(pitch) || 1.0, 0.0), 2.0),
          volume: 1.0,
          onEvent: (ev) => {
            if ((ev.type === 'end' || ev.type === 'error' || ev.type === 'cancelled') && tabId) {
              chrome.tabs.sendMessage(tabId, { type: 'TTS_DONE', payload: { requestId } }).catch(() => {})
            }
          },
        }
        if (vName) ttsOpts.voiceName = vName
        chrome.tts.speak(safeText, ttsOpts, () => {
          if (chrome.runtime.lastError && tabId) {
            // chrome.tts failed — tell content to use Web Speech fallback
            chrome.tabs.sendMessage(tabId, { type: 'TTS_FALLBACK', payload: { requestId } }).catch(() => {})
          }
        })
        sendResponse({ success: true })
        break
      }

      case 'TTS_STOP': {
        chrome.tts.stop()
        sendResponse({ success: true })
        break
      }

      default:
        sendResponse({ success: false, error: 'Unknown message type' })
    }
  } catch (error) {
    console.error('Background handler error:', error)
    sendResponse({ success: false, error: String(error) })
  }
}

async function handleAlarm(alarmName: string): Promise<void> {
  const settings = await StorageService.getSettings()

  if (alarmName.startsWith('reminder_')) {
    const ai = new AIService(settings)
    const agent = new ReminderAgent(ai, settings)
    await agent.handleAlarmFired(alarmName)
    return
  }

  if (alarmName.startsWith('focus_end_')) {
    const agent = new FocusAgent(settings)
    await agent.handleFocusAlarm(alarmName)
    return
  }

  switch (alarmName) {
    case 'water_reminder':
    case 'eye_reminder':
    case 'wellness_check':
    case 'long_work_check': {
      const agent = new WellnessAgent(settings)
      const chatMessage = await agent.handleWellnessAlarm(alarmName)
      if (chatMessage) {
        await saveAssistantMessageToHistory(chatMessage, 'wellness')
        chrome.runtime.sendMessage({
          type: 'WELLNESS_ALERT',
          payload: { message: chatMessage, title: 'Wellness Reminder' },
        }).catch(() => {})
      }
      break
    }

    case 'daily_summary': {
      const now = new Date()
      if (now.getHours() === 18 && now.getMinutes() < 60) {
        const ai = new AIService(settings)
        const agent = new SummaryAgent(ai, settings)
        await agent.generateAndScheduleEndOfDay()
      }
      break
    }

    case 'save_activity': {
      await ActivityTracker.saveCurrentTab()
      break
    }

    case 'proactive_checkin': {
      await handleProactiveCheckIn(settings)
      break
    }

    case 'idle_wellness_check': {
      await IdleDetector.checkWellness()
      break
    }
  }
}

async function handleProactiveCheckIn(settings: Awaited<ReturnType<typeof StorageService.getSettings>>): Promise<void> {
  if (!settings.extensionEnabled || !settings.proactiveChatEnabled) return

  const idleStats = IdleDetector.getCurrentStats()
  if (idleStats.state !== 'active') return

  const [startHour, startMinute] = settings.workStartTime.split(':').map(Number)
  const [endHour, endMinute] = settings.workEndTime.split(':').map(Number)
  const now = new Date()
  const currentMinutes = now.getHours() * 60 + now.getMinutes()
  const startMinutes = startHour * 60 + startMinute
  const endMinutes = endHour * 60 + endMinute
  if (currentMinutes < startMinutes || currentMinutes > endMinutes) return

  const pendingTodos = (await StorageService.getTodos()).filter((todo) => !todo.completed).length
  const activity = await ActivityTracker.getTodayStats()
  const messages = [
    `Hey ${settings.name}, quick check-in. You have ${pendingTodos} pending task${pendingTodos === 1 ? '' : 's'}. Need help prioritizing?`,
    `Still with you, ${settings.name}. Productivity is at ${activity.productivityScore}%. Want to start a short focus session?`,
    'Small reset moment: drink water, relax your shoulders, and tell me what you want to finish next.',
    'I am listening when you need me. What should we work on now?',
  ]
  const message = messages[Math.floor(Math.random() * messages.length)]

  chrome.runtime.sendMessage({
    type: 'PROACTIVE_CHECKIN',
    payload: {
      title: 'AI Personal Assistant Check-in',
      message,
      speak: settings.voiceEnabled,
    },
  }).catch(() => {})

  await NotificationService.show(`proactive_checkin_${Date.now()}`, {
    title: 'AI Personal Assistant Check-in',
    message,
  })
}

async function saveToConversationHistory(userMessage: string, assistantMessage: string): Promise<void> {
  const history = await StorageService.getConversationHistory()
  const sessionId = history?.sessionId ?? `session_${Date.now()}`

  const messages = history?.messages ?? []
  messages.push({
    id: `msg_${Date.now()}_u`,
    role: 'user',
    content: userMessage,
    timestamp: Date.now(),
  })
  messages.push({
    id: `msg_${Date.now()}_a`,
    role: 'assistant',
    content: assistantMessage,
    timestamp: Date.now(),
  })

  await StorageService.saveConversationHistory({
    messages,
    sessionId,
    startTime: history?.startTime ?? Date.now(),
  })
}

async function saveAssistantMessageToHistory(content: string, cardType?: string): Promise<void> {
  const history = await StorageService.getConversationHistory()
  const sessionId = history?.sessionId ?? `session_${Date.now()}`
  const messages = history?.messages ?? []
  messages.push({
    id: `msg_${Date.now()}_a`,
    role: 'assistant',
    content,
    timestamp: Date.now(),
    cardType: cardType as never,
    agentUsed: 'wellness' as never,
  })
  await StorageService.saveConversationHistory({
    messages,
    sessionId,
    startTime: history?.startTime ?? Date.now(),
  })
}

console.log('AI Personal Assistant Background Service Worker initialized')
