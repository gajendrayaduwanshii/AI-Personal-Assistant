export type AgentType =
  | 'master'
  | 'wellness'
  | 'productivity'
  | 'weather'
  | 'reminder'
  | 'notes'
  | 'todo'
  | 'activity'
  | 'focus'
  | 'summary'
  | 'voice'

export type IntentType =
  | 'weather'
  | 'todo'
  | 'reminder'
  | 'note'
  | 'focus'
  | 'wellness'
  | 'activity'
  | 'summary'
  | 'chat'
  | 'settings'
  | 'unknown'

export type AssistantState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'notification'

export type MessageRole = 'user' | 'assistant' | 'system'

export type CardType =
  | 'weather'
  | 'todo'
  | 'reminder'
  | 'analytics'
  | 'focus'
  | 'summary'
  | 'notes'
  | 'wellness'
  | 'text'

export interface Message {
  id: string
  role: MessageRole
  content: string
  timestamp: number
  cardType?: CardType
  cardData?: unknown
  agentUsed?: AgentType
  isTyping?: boolean
}

export interface ConversationHistory {
  messages: Message[]
  sessionId: string
  startTime: number
}

export interface WeatherData {
  city: string
  country: string
  temperature: number
  feelsLike: number
  humidity: number
  description: string
  icon: string
  windSpeed: number
  pressure: number
  visibility: number
  forecast?: WeatherForecast[]
}

export interface WeatherForecast {
  date: string
  day: string
  minTemp: number
  maxTemp: number
  description: string
  icon: string
}

export interface Todo {
  id: string
  text: string
  completed: boolean
  priority: 'low' | 'medium' | 'high'
  dueDate?: string
  createdAt: number
  completedAt?: number
  tags?: string[]
}

export interface Reminder {
  id: string
  title: string
  message: string
  time: number
  recurring: boolean
  recurringPattern?: 'daily' | 'weekly' | 'hourly' | 'custom'
  recurringInterval?: number
  active: boolean
  createdAt: number
  lastTriggered?: number
}

export interface Note {
  id: string
  title: string
  content: string
  tags: string[]
  createdAt: number
  updatedAt: number
  pinned: boolean
  color?: string
}

export interface ActivityData {
  domain: string
  title: string
  url: string
  timeSpent: number
  category: 'productive' | 'neutral' | 'distraction'
  productivityScore: number
  date: string
  visits: number
}

export interface DailyActivity {
  date: string
  totalTime: number
  productiveTime: number
  distractionTime: number
  productivityScore: number
  topSites: ActivityData[]
  focusSessions: FocusSession[]
  breaksCount: number
  workDuration: number
}

export interface FocusSession {
  id: string
  duration: number
  startTime: number
  endTime?: number
  status: 'running' | 'paused' | 'completed' | 'stopped'
  type: 'pomodoro' | 'custom'
  completedCycles: number
}

export interface WellnessData {
  workStreak: number
  lastBreak: number
  waterReminders: number
  stretchReminders: number
  eyeReminders: number
  workStartTime: number
}

export interface DailySummary {
  date: string
  productivityScore: number
  focusedWork: number
  breaksCount: number
  tasksCompleted: number
  tasksTotal: number
  topSite: string
  totalBrowsingTime: number
  wellnessScore: number
  notesCreated: number
  remindersCompleted: number
  insights: string[]
}

export interface UserSettings {
  name: string
  city: string
  language: 'en' | 'hi' | 'hinglish'
  aiProvider: 'claude' | 'openai' | 'gemini' | 'ollama'
  apiKey: string
  model: string
  ollamaBaseUrl: string
  weatherApiKey: string
  voiceEnabled: boolean
  alwaysListenEnabled: boolean
  voiceLanguage: string
  voiceName: string
  voiceRate: number
  voicePitch: number
  proactiveChatEnabled: boolean
  proactiveChatInterval: number
  wellnessEnabled: boolean
  activityTrackingEnabled: boolean
  breakInterval: number
  waterReminderInterval: number
  workStartTime: string
  workEndTime: string
  focusNotifications: boolean
  theme: 'dark' | 'light'
  extensionEnabled: boolean
}

export interface ChromeMessage {
  type: string
  payload?: unknown
}

export interface AgentResponse {
  success: boolean
  message: string
  cardType?: CardType
  cardData?: unknown
  agentUsed: AgentType
  error?: string
}

export interface ProductivitySite {
  domain: string
  category: 'productive' | 'neutral' | 'distraction'
  score: number
}
