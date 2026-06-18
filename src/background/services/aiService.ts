import type { UserSettings } from '../../types'

export interface AIMessage {
  role: 'user' | 'assistant' | 'system'
  content: string
}

export interface AIResponse {
  content: string
  usage?: { inputTokens: number; outputTokens: number }
}

export class AIService {
  private settings: UserSettings

  constructor(settings: UserSettings) {
    this.settings = settings
  }

  async complete(
    messages: AIMessage[],
    systemPrompt?: string,
    maxTokens = 1024
  ): Promise<AIResponse> {
    const provider = this.settings.aiProvider

    switch (provider) {
      case 'claude':
        return this.completeClaude(messages, systemPrompt, maxTokens)
      case 'openai':
        return this.completeOpenAI(messages, systemPrompt, maxTokens)
      case 'gemini':
        return this.completeGemini(messages, systemPrompt, maxTokens)
      case 'ollama':
        return this.completeOllama(messages, systemPrompt, maxTokens)
      default:
        return this.completeOllama(messages, systemPrompt, maxTokens)
    }
  }

  // ─── Ollama (local) ────────────────────────────────────────────────────────

  private async completeOllama(
    messages: AIMessage[],
    systemPrompt?: string,
    maxTokens = 1024
  ): Promise<AIResponse> {
    const model = this.settings.model || 'qwen2.5:1.5b'
    const baseUrl = this.settings.ollamaBaseUrl || 'http://localhost:11434'

    // Build message list — prepend system prompt as a system message
    const allMessages: AIMessage[] = []
    if (systemPrompt) {
      allMessages.push({ role: 'system', content: systemPrompt })
    }
    allMessages.push(...messages)

    let response: Response
    try {
      response = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: allMessages.map((m) => ({ role: m.role, content: m.content })),
          stream: false,
          options: {
            num_predict: maxTokens,
            temperature: 0.7,
          },
        }),
      })
    } catch (err) {
      throw new Error(
        `Cannot connect to Ollama at ${baseUrl}. Make sure Ollama is running: "ollama serve"`
      )
    }

    if (!response.ok) {
      const text = await response.text()
      if (response.status === 403) {
        throw new Error(
          'Ollama blocked this Chrome extension origin. Restart Ollama with: OLLAMA_ORIGINS="chrome-extension://*" ollama serve'
        )
      }
      throw new Error(`Ollama error ${response.status}: ${text}`)
    }

    const data = await response.json()
    return {
      content: data.message?.content ?? data.response ?? '',
      usage: {
        inputTokens: data.prompt_eval_count ?? 0,
        outputTokens: data.eval_count ?? 0,
      },
    }
  }

  async listOllamaModels(baseUrl = 'http://localhost:11434'): Promise<string[]> {
    try {
      const res = await fetch(`${baseUrl}/api/tags`)
      if (!res.ok) return []
      const data = await res.json()
      return (data.models ?? []).map((m: { name: string }) => m.name)
    } catch {
      return []
    }
  }

  // ─── Claude ───────────────────────────────────────────────────────────────

  private async completeClaude(
    messages: AIMessage[],
    systemPrompt?: string,
    maxTokens = 1024
  ): Promise<AIResponse> {
    const apiKey = this.settings.apiKey
    if (!apiKey) throw new Error('Claude API key not configured. Please add your API key in settings.')

    const model = this.settings.model || 'claude-sonnet-4-6'

    const body: Record<string, unknown> = {
      model,
      max_tokens: maxTokens,
      messages: messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({ role: m.role, content: m.content })),
    }

    if (systemPrompt) body.system = systemPrompt

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      const error = await response.text()
      throw new Error(`Claude API error: ${response.status} - ${error}`)
    }

    const data = await response.json()
    return {
      content: data.content[0].text,
      usage: {
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0,
      },
    }
  }

  // ─── OpenAI ───────────────────────────────────────────────────────────────

  private async completeOpenAI(
    messages: AIMessage[],
    systemPrompt?: string,
    maxTokens = 1024
  ): Promise<AIResponse> {
    const apiKey = this.settings.apiKey
    if (!apiKey) throw new Error('OpenAI API key not configured.')

    const model = this.settings.model || 'gpt-4o'
    const allMessages: AIMessage[] = systemPrompt
      ? [{ role: 'system', content: systemPrompt }, ...messages]
      : messages

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: allMessages,
      }),
    })

    if (!response.ok) throw new Error(`OpenAI error: ${response.status}`)

    const data = await response.json()
    return {
      content: data.choices[0].message.content,
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
      },
    }
  }

  // ─── Gemini ───────────────────────────────────────────────────────────────

  private async completeGemini(
    messages: AIMessage[],
    systemPrompt?: string,
    maxTokens = 1024
  ): Promise<AIResponse> {
    const apiKey = this.settings.apiKey
    if (!apiKey) throw new Error('Gemini API key not configured.')

    const model = this.settings.model || 'gemini-1.5-pro'

    const contents = messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }))

    const body: Record<string, unknown> = {
      contents,
      generationConfig: { maxOutputTokens: maxTokens },
    }

    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] }
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    )

    if (!response.ok) throw new Error(`Gemini error: ${response.status}`)

    const data = await response.json()
    return {
      content: data.candidates[0].content.parts[0].text,
    }
  }

  // ─── Intent Detection ─────────────────────────────────────────────────────

  async detectIntent(userMessage: string): Promise<{
    intent: string
    confidence: number
    entities: Record<string, string>
  }> {
    // For small local models (Ollama qwen2.5:1.5b etc.) use rule-based fallback
    // combined with a compact prompt to improve reliability
    const isSmallModel =
      this.settings.aiProvider === 'ollama' ||
      this.settings.model?.includes('1.5b') ||
      this.settings.model?.includes('0.5b') ||
      this.settings.model?.includes('3b')

    if (isSmallModel) {
      return this.detectIntentRuleBased(userMessage)
    }

    const prompt = `Analyze this message for a personal AI assistant. Return ONLY valid JSON.

Message: "${userMessage}"

JSON format: {"intent":"<one of: weather|todo|reminder|note|focus|wellness|activity|summary|chat|settings>","confidence":<0-1>,"entities":{<key:value pairs>}}

Examples:
"weather in Pune" -> {"intent":"weather","confidence":0.98,"entities":{"city":"Pune"}}
"remind me in 30 min to drink water" -> {"intent":"reminder","confidence":0.97,"entities":{"title":"Drink water","delay":"30","unit":"minutes"}}
"add task finish report" -> {"intent":"todo","confidence":0.96,"entities":{"title":"Finish report"}}
"start 25 min focus" -> {"intent":"focus","confidence":0.98,"entities":{"duration":"25"}}
"how productive today" -> {"intent":"activity","confidence":0.95,"entities":{}}
"daily summary" -> {"intent":"summary","confidence":0.94,"entities":{}}
"save note meeting" -> {"intent":"note","confidence":0.96,"entities":{"title":"Meeting"}}

Return ONLY the JSON object:`

    try {
      const response = await this.complete([{ role: 'user', content: prompt }], undefined, 200)
      const raw = response.content.trim()
      // Extract JSON from response robustly
      const jsonMatch = raw.match(/\{[\s\S]*\}/)
      if (!jsonMatch) throw new Error('No JSON found')
      return JSON.parse(jsonMatch[0])
    } catch {
      return this.detectIntentRuleBased(userMessage)
    }
  }

  // Rule-based intent detection — fast, no LLM call, works with any model
  private detectIntentRuleBased(message: string): {
    intent: string
    confidence: number
    entities: Record<string, string>
  } {
    const lower = message.toLowerCase()
    const entities: Record<string, string> = {}

    // Weather
    if (lower.match(/\b(weather|temperature|rain|sunny|cloudy|forecast|mausam|barish)\b/)) {
      const cityMatch = lower.match(/\b(?:in|at|for)\s+([a-z]+(?:\s+[a-z]+)?)/i)
      if (cityMatch) entities.city = cityMatch[1].trim()
      return { intent: 'weather', confidence: 0.95, entities }
    }

    // Reminder
    if (lower.match(/\b(remind|reminder|alert|याद|याद दिला)\b/)) {
      const minMatch = lower.match(/(\d+)\s*(?:minute|min|mins)/i)
      const hrMatch = lower.match(/(\d+)\s*(?:hour|hr|hrs)/i)
      if (minMatch) { entities.delay = minMatch[1]; entities.unit = 'minutes' }
      if (hrMatch) { entities.delay = hrMatch[1]; entities.unit = 'hours' }
      return { intent: 'reminder', confidence: 0.93, entities }
    }

    // Todo / Task
    if (lower.match(/\b(task|todo|add task|create task|kaam|काम|add|complete task|mark done)\b/)) {
      const titleMatch = lower.replace(/\b(add|create|new|make|task|todo|kaam)\b/gi, '').trim()
      if (titleMatch.length > 2) entities.title = titleMatch
      return { intent: 'todo', confidence: 0.92, entities }
    }

    // Focus
    if (lower.match(/\b(focus|pomodoro|deep work|concentrate|focus mode|dhyan)\b/)) {
      const durMatch = lower.match(/(\d+)\s*(?:minute|min|mins)/i)
      if (durMatch) entities.duration = durMatch[1]
      return { intent: 'focus', confidence: 0.94, entities }
    }

    // Wellness
    if (lower.match(/\b(wellness|health|break|rest|aram|pani|water|stretch|walk|exercise)\b/)) {
      return { intent: 'wellness', confidence: 0.90, entities }
    }

    // Activity / Productivity
    if (lower.match(/\b(productive|productivity|activity|site|browser|usage|kya kiya|aaj)\b/)) {
      return { intent: 'activity', confidence: 0.91, entities }
    }

    // Summary
    if (lower.match(/\b(summary|summarize|today|aaj ka|report|din)\b/)) {
      return { intent: 'summary', confidence: 0.89, entities }
    }

    // Note
    if (lower.match(/\b(note|save|remember|jot|write|likho|याद)\b/)) {
      return { intent: 'note', confidence: 0.90, entities }
    }

    // Settings
    if (lower.match(/\b(setting|config|change|update|api key|city|name)\b/)) {
      return { intent: 'settings', confidence: 0.88, entities }
    }

    return { intent: 'chat', confidence: 0.5, entities }
  }
}
