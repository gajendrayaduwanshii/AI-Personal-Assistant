import type { AgentResponse, UserSettings, IntentType } from '../../types'
import { AIService } from '../services/aiService'
import { StorageService } from '../services/storageService'
import { WeatherAgent } from './weatherAgent'
import { TodoAgent } from './todoAgent'
import { ReminderAgent } from './reminderAgent'
import { NotesAgent } from './notesAgent'
import { FocusAgent } from './focusAgent'
import { WellnessAgent } from './wellnessAgent'
import { ActivityAgent } from './activityAgent'
import { SummaryAgent } from './summaryAgent'

export class MasterAgent {
  private ai: AIService
  private settings: UserSettings

  constructor(settings: UserSettings) {
    this.settings = settings
    this.ai = new AIService(settings)
  }

  async process(userMessage: string): Promise<AgentResponse> {
    try {
      const { intent, entities } = await this.ai.detectIntent(userMessage)

      switch (intent as IntentType) {
        case 'weather':
          return new WeatherAgent(this.settings).execute(entities)

        case 'todo':
          return new TodoAgent(this.ai, this.settings).execute(intent, userMessage, entities)

        case 'reminder':
          return new ReminderAgent(this.ai, this.settings).execute(userMessage, entities)

        case 'note':
          return new NotesAgent(this.ai, this.settings).execute(userMessage, entities)

        case 'focus':
          return new FocusAgent(this.settings).execute(userMessage, entities)

        case 'wellness':
          return new WellnessAgent(this.settings).execute(userMessage)

        case 'activity':
          return new ActivityAgent(this.settings).execute(userMessage, entities)

        case 'summary':
          return new SummaryAgent(this.ai, this.settings).execute()

        case 'settings':
          return this.handleSettings(userMessage, entities)

        case 'chat':
        default:
          return this.handleChat(userMessage)
      }
    } catch (error) {
      console.error('MasterAgent error:', error)
      return {
        success: false,
        message: `I encountered an error: ${error instanceof Error ? error.message : 'Unknown error'}. Please check your API key in settings.`,
        agentUsed: 'master',
        error: String(error),
      }
    }
  }

  private async handleChat(userMessage: string): Promise<AgentResponse> {
    const history = await StorageService.getConversationHistory()
    const recentMessages = history?.messages.slice(-10) ?? []
    const wellness = await StorageService.getWellnessData()
    const workMinutes = Math.round((Date.now() - wellness.workStartTime) / 60000)

    const systemPrompt = this.buildSystemPrompt(workMinutes, userMessage)

    const messages = [
      ...recentMessages.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
      { role: 'user' as const, content: userMessage },
    ]

    const response = await this.ai.complete(messages, systemPrompt, 512)

    return {
      success: true,
      message: response.content,
      cardType: 'text',
      agentUsed: 'master',
    }
  }

  private buildSystemPrompt(workMinutes: number, userMessage: string): string {
    const hour = new Date().getHours()
    const greeting =
      hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

    void userMessage
    const languageInstruction = 'Respond only in English. Do not reply in Hindi or Hinglish for now.'

    return `You are AI Personal Assistant, an intelligent AI personal assistant for ${this.settings.name}. You are professional, friendly, concise, and genuinely helpful.

Current context:
- Time: ${new Date().toLocaleTimeString()} (${greeting})
- Work duration today: ${workMinutes} minutes
- User's city: ${this.settings.city}
- Language preference: English only

Personality:
- Address the user as "${this.settings.name}"
- Be proactive in suggestions
- Keep responses concise but complete
- Show personality and warmth
- Use a helpful, slightly formal tone

For capability questions, tell the user you can: check weather, manage todos, set reminders, take notes, track focus sessions, monitor productivity, provide wellness reminders, and generate daily summaries.

Language: ${languageInstruction}`
  }

  private async handleSettings(userMessage: string, entities: Record<string, string>): Promise<AgentResponse> {
    if (entities.city) {
      await StorageService.saveSettings({ city: entities.city })
      return {
        success: true,
        message: `I've updated your default city to ${entities.city}.`,
        agentUsed: 'master',
      }
    }

    if (entities.name) {
      await StorageService.saveSettings({ name: entities.name })
      return {
        success: true,
        message: `I'll call you ${entities.name} from now on.`,
        agentUsed: 'master',
      }
    }

    return {
      success: true,
      message: 'You can update your settings from the Settings panel. What would you like to change?',
      agentUsed: 'master',
    }
  }

  async generateGreeting(): Promise<string> {
    const hour = new Date().getHours()
    const name = this.settings.name

    let greeting = ''
    if (hour < 12) greeting = `Good morning, ${name}!`
    else if (hour < 17) greeting = `Good afternoon, ${name}.`
    else greeting = `Good evening, ${name}.`

    const todos = await StorageService.getTodos()
    const pending = todos.filter((t) => !t.completed).length
    const wellness = await StorageService.getWellnessData()
    const workMinutes = Math.round((Date.now() - wellness.workStartTime) / 60000)

    let context = ''
    if (pending > 0) context += ` You have ${pending} pending task${pending !== 1 ? 's' : ''}.`
    if (workMinutes > 90) context += ` You've been working for ${workMinutes} minutes — consider taking a break.`

    return greeting + context + ' How can I assist you today?'
  }
}

function detectMessageLanguage(message: string): 'en' | 'hi' | 'hinglish' {
  if (/[\u0900-\u097F]/.test(message)) return 'hi'
  const normalized = message.toLowerCase()
  const hinglishWords = [
    'hai', 'hain', 'he', 'nahi', 'nhi', 'nahin', 'kya', 'kaise', 'kaisa',
    'mujhe', 'muje', 'mera', 'meri', 'mere', 'aap', 'tum', 'kar', 'karo',
    'lag', 'raha', 'rahi', 'theek', 'thik', 'sahi', 'batao', 'chahiye',
  ]
  const hits = hinglishWords.filter((word) => new RegExp(`\\b${word}\\b`).test(normalized)).length
  return hits >= 2 ? 'hinglish' : 'en'
}
