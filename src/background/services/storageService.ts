import type {
  UserSettings,
  Todo,
  Note,
  Reminder,
  ActivityData,
  DailyActivity,
  FocusSession,
  WellnessData,
  ConversationHistory,
  DailySummary,
} from '../../types'

const KEYS = {
  SETTINGS: 'ai_personal_assistant_settings',
  TODOS: 'ai_personal_assistant_todos',
  NOTES: 'ai_personal_assistant_notes',
  REMINDERS: 'ai_personal_assistant_reminders',
  ACTIVITY: 'ai_personal_assistant_activity',
  DAILY_ACTIVITY: 'ai_personal_assistant_daily_activity',
  FOCUS_SESSIONS: 'ai_personal_assistant_focus_sessions',
  WELLNESS: 'ai_personal_assistant_wellness',
  CONVERSATION: 'ai_personal_assistant_conversation',
  DAILY_SUMMARIES: 'ai_personal_assistant_daily_summaries',
  CURRENT_FOCUS: 'ai_personal_assistant_current_focus',
}

const DEFAULT_SETTINGS: UserSettings = {
  name: 'User',
  city: 'Pune',
  language: 'en',
  aiProvider: 'ollama',
  apiKey: '',
  model: 'qwen2.5:1.5b',
  ollamaBaseUrl: 'http://localhost:11434',
  weatherApiKey: '',
  voiceEnabled: true,
  alwaysListenEnabled: false,
  voiceLanguage: 'en-US',
  voiceName: '',
  voiceRate: 0.86,
  voicePitch: 0.92,
  proactiveChatEnabled: true,
  proactiveChatInterval: 45,
  wellnessEnabled: true,
  activityTrackingEnabled: true,
  breakInterval: 90,
  waterReminderInterval: 60,
  workStartTime: '09:00',
  workEndTime: '18:00',
  focusNotifications: true,
  theme: 'dark',
  extensionEnabled: true,
}

async function get<T>(key: string): Promise<T | null> {
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (result) => {
      resolve(result[key] ?? null)
    })
  })
}

async function set(key: string, value: unknown): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: value }, resolve)
  })
}

export const StorageService = {
  async getSettings(): Promise<UserSettings> {
    const settings = await get<UserSettings>(KEYS.SETTINGS)
    const merged = { ...DEFAULT_SETTINGS, ...settings }
    if (settings?.language === 'hi' && settings.voiceLanguage === 'hi-IN' && !settings.voiceName) {
      return {
        ...merged,
        language: 'en',
        voiceLanguage: 'en-US',
      }
    }
    return merged
  },

  async saveSettings(settings: Partial<UserSettings>): Promise<void> {
    const current = await this.getSettings()
    await set(KEYS.SETTINGS, { ...current, ...settings })
  },

  async getTodos(): Promise<Todo[]> {
    return (await get<Todo[]>(KEYS.TODOS)) ?? []
  },

  async saveTodo(todo: Todo): Promise<void> {
    const todos = await this.getTodos()
    const idx = todos.findIndex((t) => t.id === todo.id)
    if (idx >= 0) todos[idx] = todo
    else todos.unshift(todo)
    await set(KEYS.TODOS, todos)
  },

  async deleteTodo(id: string): Promise<void> {
    const todos = await this.getTodos()
    await set(KEYS.TODOS, todos.filter((t) => t.id !== id))
  },

  async updateTodo(id: string, updates: Partial<Todo>): Promise<void> {
    const todos = await this.getTodos()
    const idx = todos.findIndex((t) => t.id === id)
    if (idx >= 0) {
      todos[idx] = { ...todos[idx], ...updates }
      await set(KEYS.TODOS, todos)
    }
  },

  async getNotes(): Promise<Note[]> {
    return (await get<Note[]>(KEYS.NOTES)) ?? []
  },

  async saveNote(note: Note): Promise<void> {
    const notes = await this.getNotes()
    const idx = notes.findIndex((n) => n.id === note.id)
    if (idx >= 0) notes[idx] = note
    else notes.unshift(note)
    await set(KEYS.NOTES, notes)
  },

  async deleteNote(id: string): Promise<void> {
    const notes = await this.getNotes()
    await set(KEYS.NOTES, notes.filter((n) => n.id !== id))
  },

  async getReminders(): Promise<Reminder[]> {
    return (await get<Reminder[]>(KEYS.REMINDERS)) ?? []
  },

  async saveReminder(reminder: Reminder): Promise<void> {
    const reminders = await this.getReminders()
    const idx = reminders.findIndex((r) => r.id === reminder.id)
    if (idx >= 0) reminders[idx] = reminder
    else reminders.unshift(reminder)
    await set(KEYS.REMINDERS, reminders)
  },

  async deleteReminder(id: string): Promise<void> {
    const reminders = await this.getReminders()
    await set(KEYS.REMINDERS, reminders.filter((r) => r.id !== id))
  },

  async getActivityData(): Promise<ActivityData[]> {
    return (await get<ActivityData[]>(KEYS.ACTIVITY)) ?? []
  },

  async saveActivityData(data: ActivityData[]): Promise<void> {
    await set(KEYS.ACTIVITY, data)
  },

  async getDailyActivity(date?: string): Promise<DailyActivity | null> {
    const key = date ?? new Date().toISOString().split('T')[0]
    const all = (await get<Record<string, DailyActivity>>(KEYS.DAILY_ACTIVITY)) ?? {}
    return all[key] ?? null
  },

  async saveDailyActivity(activity: DailyActivity): Promise<void> {
    const all = (await get<Record<string, DailyActivity>>(KEYS.DAILY_ACTIVITY)) ?? {}
    all[activity.date] = activity
    const keys = Object.keys(all).sort().slice(-30)
    const trimmed: Record<string, DailyActivity> = {}
    keys.forEach((k) => { trimmed[k] = all[k] })
    await set(KEYS.DAILY_ACTIVITY, trimmed)
  },

  async getCurrentFocusSession(): Promise<FocusSession | null> {
    return get<FocusSession>(KEYS.CURRENT_FOCUS)
  },

  async saveCurrentFocusSession(session: FocusSession | null): Promise<void> {
    await set(KEYS.CURRENT_FOCUS, session)
  },

  async getFocusSessions(): Promise<FocusSession[]> {
    return (await get<FocusSession[]>(KEYS.FOCUS_SESSIONS)) ?? []
  },

  async saveFocusSession(session: FocusSession): Promise<void> {
    const sessions = await this.getFocusSessions()
    sessions.unshift(session)
    await set(KEYS.FOCUS_SESSIONS, sessions.slice(0, 100))
  },

  async getWellnessData(): Promise<WellnessData> {
    return (await get<WellnessData>(KEYS.WELLNESS)) ?? {
      workStreak: 0,
      lastBreak: Date.now(),
      waterReminders: 0,
      stretchReminders: 0,
      eyeReminders: 0,
      workStartTime: Date.now(),
    }
  },

  async saveWellnessData(data: Partial<WellnessData>): Promise<void> {
    const current = await this.getWellnessData()
    await set(KEYS.WELLNESS, { ...current, ...data })
  },

  async getConversationHistory(): Promise<ConversationHistory | null> {
    return get<ConversationHistory>(KEYS.CONVERSATION)
  },

  async saveConversationHistory(history: ConversationHistory): Promise<void> {
    const trimmed = {
      ...history,
      messages: history.messages.slice(-50),
    }
    await set(KEYS.CONVERSATION, trimmed)
  },

  async getDailySummaries(): Promise<DailySummary[]> {
    return (await get<DailySummary[]>(KEYS.DAILY_SUMMARIES)) ?? []
  },

  async saveDailySummary(summary: DailySummary): Promise<void> {
    const summaries = await this.getDailySummaries()
    const idx = summaries.findIndex((s) => s.date === summary.date)
    if (idx >= 0) summaries[idx] = summary
    else summaries.unshift(summary)
    await set(KEYS.DAILY_SUMMARIES, summaries.slice(0, 30))
  },
}
