import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Trash2, Radio } from 'lucide-react'
import { MessageBubble } from './MessageBubble'
import { VoiceButton } from './VoiceButton'
import { LocalVoiceMode } from './LocalVoiceMode'
import type { Message, AssistantState, UserSettings } from '../../types'
import { sendMessage, generateId } from '../../utils/chromeMessaging'
import { speak, stopSpeaking } from '../../utils/tts'

interface Props {
  onStateChange?: (state: AssistantState) => void
}

const QUICK_ACTIONS = [
  { label: '🌤️ Weather', message: "What's the weather today?" },
  { label: '📋 Tasks', message: 'Show my tasks' },
  { label: '🎯 Focus', message: 'Start 25 minute focus mode' },
  { label: '📊 Activity', message: 'How productive was I today?' },
  { label: '📝 Summary', message: 'What did I do today?' },
  { label: '💚 Wellness', message: 'How is my wellness?' },
]

const FAST_SERVER = 'http://127.0.0.1:8765'
let fastServerAvailable: boolean | null = null

async function checkFastServer(): Promise<boolean> {
  if (fastServerAvailable !== null) return fastServerAvailable
  try {
    const res = await fetch(`${FAST_SERVER}/api/health`, { signal: AbortSignal.timeout(800) })
    fastServerAvailable = res.ok
  } catch {
    fastServerAvailable = false
  }
  // Recheck every 30 seconds
  setTimeout(() => { fastServerAvailable = null }, 30000)
  return fastServerAvailable
}

export function ChatInterface({ onStateChange }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [showLiveVoice, setShowLiveVoice] = useState(false)
  const [voiceSettings, setVoiceSettings] = useState<Partial<UserSettings>>({})
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const voiceSettingsRef = useRef<Partial<UserSettings>>({})

  useEffect(() => {
    loadConversationHistory()
    loadGreeting()
    loadVoiceSettings()

    // Listen for wellness alerts
    const listener = (message: { type: string; payload: { message?: string; title?: string } }) => {
      if (
        message.type === 'IDLE_WELCOME_BACK' ||
        message.type === 'WELLNESS_ALERT' ||
        message.type === 'WELLNESS_REMINDER' ||
        message.type === 'PROACTIVE_CHECKIN'
      ) {
        const content = message.payload.message || message.payload.title || ''
        if (content) {
          addAssistantMessage(content, 'wellness')
          speakText(content)
        }
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    return () => chrome.runtime.onMessage.removeListener(listener)
  }, [])

  useEffect(() => {
    voiceSettingsRef.current = voiceSettings
  }, [voiceSettings])

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const loadGreeting = async () => {
    const res = await sendMessage<string>('GET_GREETING')
    if (res.success && res.data) {
      addAssistantMessage(res.data)
    }
  }

  const loadConversationHistory = async () => {
    const res = await sendMessage<{ messages: Message[] }>('GET_CONVERSATION')
    if (res.success && res.data?.messages) {
      const recent = res.data.messages.slice(-20).map((m) => ({
        ...m,
        isTyping: false,
      }))
      if (recent.length > 0) setMessages(recent)
    }
  }

  const loadVoiceSettings = async () => {
    const res = await sendMessage<UserSettings>('GET_SETTINGS')
    if (res.success && res.data) {
      setVoiceSettings(res.data)
      voiceSettingsRef.current = res.data
    }
  }

  const addAssistantMessage = (
    content: string,
    cardType?: Message['cardType'],
    cardData?: unknown,
    agentUsed?: Message['agentUsed']
  ) => {
    const msg: Message = {
      id: generateId(),
      role: 'assistant',
      content,
      timestamp: Date.now(),
      cardType,
      cardData,
      agentUsed,
    }
    setMessages((prev) => [...prev, msg])
  }

  const sendChatMessage = useCallback(async (text: string) => {
    if (!text.trim() || isLoading) return

    const userMsg: Message = {
      id: generateId(),
      role: 'user',
      content: text.trim(),
      timestamp: Date.now(),
    }

    const streamingMsgId = generateId()
    const typingMsg: Message = {
      id: streamingMsgId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      isTyping: true,
    }

    setMessages((prev) => [...prev, userMsg, typingMsg])
    setInput('')
    setIsLoading(true)
    onStateChange?.('thinking')

    // ── Fast path: Python server (keyword match + cache + streaming Ollama) ──
    const useFast = await checkFastServer()

    if (useFast) {
      try {
        const settings = voiceSettingsRef.current
        const currentMessages = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }))

        // Try streaming first
        const streamRes = await fetch(`${FAST_SERVER}/api/stream`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text.trim(),
            settings,
            history: currentMessages,
          }),
          signal: AbortSignal.timeout(20000),
        })

        if (streamRes.ok && streamRes.body) {
          const reader = streamRes.body.getReader()
          const decoder = new TextDecoder()
          let accumulated = ''
          let isDone = false

          while (!isDone) {
            const { done, value } = await reader.read()
            if (done) break
            const chunk = decoder.decode(value, { stream: true })
            const lines = chunk.split('\n').filter((l) => l.startsWith('data: '))
            for (const line of lines) {
              try {
                const data = JSON.parse(line.slice(6))
                if (data.error) throw new Error(data.error)
                if (data.token) {
                  accumulated += data.token
                  // Update message in-place for streaming effect
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === streamingMsgId
                        ? { ...m, content: accumulated, isTyping: !data.done }
                        : m
                    )
                  )
                }
                if (data.done) {
                  isDone = true
                  const finalText = data.full || accumulated
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === streamingMsgId
                        ? { ...m, content: finalText, isTyping: false }
                        : m
                    )
                  )
                  speakText(finalText)
                  onStateChange?.('speaking')
                  setTimeout(() => onStateChange?.('idle'), 3000)
                }
              } catch {}
            }
          }
          setIsLoading(false)
          onStateChange?.('idle')
          return
        }
      } catch {
        // Streaming failed — fall through to regular fast server call
      }

      // Non-streaming fast server call (for JSON match / cache)
      try {
        const settings = voiceSettingsRef.current
        const res = await fetch(`${FAST_SERVER}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text.trim(), settings, history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })) }),
          signal: AbortSignal.timeout(15000),
        })
        const data = await res.json()
        if (data.success && data.message) {
          setMessages((prev) => prev.map((m) => m.id === streamingMsgId ? { ...m, content: data.message, isTyping: false } : m))
          speakText(data.message)
          onStateChange?.('speaking')
          setTimeout(() => onStateChange?.('idle'), 3000)
          setIsLoading(false)
          return
        }
      } catch {
        // Fall through to background worker
      }
    }

    // ── Fallback: Background worker (existing path) ────────────────────────
    try {
      const res = await sendMessage<{
        message: string
        cardType?: Message['cardType']
        cardData?: unknown
        agentUsed?: Message['agentUsed']
        success: boolean
      }>('CHAT_MESSAGE', { message: text.trim() })

      setMessages((prev) => prev.filter((m) => m.id !== streamingMsgId))

      if (res.success && res.data) {
        const { message, cardType, cardData, agentUsed } = res.data
        addAssistantMessage(message, cardType, cardData, agentUsed)
        speakText(message)
        onStateChange?.('speaking')
        setTimeout(() => onStateChange?.('idle'), 3000)
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== streamingMsgId))
        addAssistantMessage("I'm having trouble connecting. Please check your API key in settings.")
      }
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== streamingMsgId))
      addAssistantMessage("Something went wrong. Please try again.")
    } finally {
      setIsLoading(false)
      onStateChange?.('idle')
    }
  }, [isLoading, onStateChange, messages])

  const speakText = (text: string) => {
    const settings = voiceSettingsRef.current
    if (!settings.voiceEnabled) return
    const lang = getSpeechLanguage(text, settings.voiceLanguage || 'en-IN')
    speak(text.slice(0, 250), {
      lang,
      rate: getSpeechRate(lang, settings.voiceRate),
      pitch: getSpeechPitch(lang, settings.voicePitch),
      voiceName: settings.voiceName,
    })
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendChatMessage(input)
    }
  }

  const clearChat = async () => {
    await sendMessage('CLEAR_CONVERSATION')
    setMessages([])
    loadGreeting()
  }

  const handleVoiceTranscript = (text: string) => {
    setInput(text)
    sendChatMessage(text)
  }

  return (
    <div className="relative flex flex-col h-full">
      {/* Live Voice Mode overlay */}
      <AnimatePresence>
        {showLiveVoice && (
          <LocalVoiceMode
            voiceLanguage={voiceSettings.voiceLanguage}
            voiceName={voiceSettings.voiceName}
            voiceRate={voiceSettings.voiceRate}
            voicePitch={voiceSettings.voicePitch}
            userName={voiceSettings.name ?? 'User'}
            onClose={() => setShowLiveVoice(false)}
          />
        )}
      </AnimatePresence>
      {/* Quick actions */}
      {messages.length <= 1 && (
        <motion.div
          className="px-3 py-2 flex gap-1.5 overflow-x-auto flex-wrap"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          {QUICK_ACTIONS.map((action) => (
            <button
              key={action.label}
              onClick={() => sendChatMessage(action.message)}
              className="flex-shrink-0 text-[10px] px-2.5 py-1.5 rounded-full border border-ai-personal-assistant-border/40 text-ai-personal-assistant-muted hover:border-ai-personal-assistant-primary/40 hover:text-ai-personal-assistant-primary transition-all bg-ai-personal-assistant-dark/40"
            >
              {action.label}
            </button>
          ))}
        </motion.div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        <AnimatePresence>
          {messages.length === 0 && (
            <motion.div
              className="flex flex-col items-center justify-center h-32 text-center"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            >
              <div className="text-2xl mb-2">✨</div>
              <div className="text-ai-personal-assistant-muted text-xs">
                Ask me anything or use quick actions above
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="px-3 pb-3 pt-2 border-t border-ai-personal-assistant-border/20">
        <div className="flex items-end gap-2">
          <div className="flex-1 relative">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask AI Personal Assistant anything..."
              rows={1}
              className="input-ai-personal-assistant resize-none text-sm pr-2 leading-5"
              style={{ minHeight: '36px', maxHeight: '100px' }}
            />
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            {/* Live Voice Mode — no AI, instant keyword-based conversation */}
            <motion.button
              onClick={() => setShowLiveVoice(true)}
              disabled={isLoading}
              title="Live Voice Mode — bolo aur pao instant jawab (No AI needed)"
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                isLoading
                  ? 'opacity-40 cursor-not-allowed bg-ai-personal-assistant-dark/40 border border-ai-personal-assistant-border/20 text-ai-personal-assistant-muted/40'
                  : 'bg-ai-personal-assistant-accent/10 border border-ai-personal-assistant-accent/30 text-ai-personal-assistant-accent hover:bg-ai-personal-assistant-accent/20'
              }`}
              whileTap={!isLoading ? { scale: 0.9 } : {}}
            >
              <Radio size={14} />
            </motion.button>

            <VoiceButton
              onTranscript={handleVoiceTranscript}
              onStateChange={(listening) => {
                setIsListening(listening)
                onStateChange?.(listening ? 'listening' : 'idle')
              }}
              disabled={isLoading}
              voiceLanguage={voiceSettings.voiceLanguage}
            />

            <motion.button
              onClick={() => sendChatMessage(input)}
              disabled={!input.trim() || isLoading}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                input.trim() && !isLoading
                  ? 'bg-ai-personal-assistant-primary/20 border border-ai-personal-assistant-primary/50 text-ai-personal-assistant-primary hover:bg-ai-personal-assistant-primary/30'
                  : 'bg-ai-personal-assistant-dark/40 border border-ai-personal-assistant-border/20 text-ai-personal-assistant-muted/40 cursor-not-allowed'
              }`}
              whileTap={input.trim() && !isLoading ? { scale: 0.9 } : {}}
            >
              {isLoading ? (
                <motion.div
                  className="w-3.5 h-3.5 rounded-full border-2 border-ai-personal-assistant-primary/40 border-t-ai-personal-assistant-primary"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 0.8, repeat: Infinity, ease: 'linear' }}
                />
              ) : (
                <Send size={14} />
              )}
            </motion.button>

            <button
              onClick={clearChat}
              className="w-8 h-8 rounded-full flex items-center justify-center text-ai-personal-assistant-muted hover:text-ai-personal-assistant-danger transition-colors"
              title="Clear chat"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function pickVoice(voices: SpeechSynthesisVoice[], selectedName: string, lang: string): SpeechSynthesisVoice | undefined {
  if (!voices.length) return undefined
  const selected = selectedName ? voices.find((voice) => voice.name === selectedName) : undefined
  if (selected && !isRoboticVoice(selected.name)) return selected

  const langPrefix = lang.split('-')[0].toLowerCase()
  const isHindi = langPrefix === 'hi'
  const preferredNames = isHindi
    ? [
      'google हिन्दी',
      'google hindi',
      'microsoft swara online',
      'microsoft madhur online',
      'microsoft kalpana',
      'hindi',
      'हिन्दी',
      'natural',
      'neural',
      'online',
    ]
    : [
      'microsoft guy online',
      'microsoft ryan online',
      'microsoft brian online',
      'microsoft aria online',
      'microsoft jenny online',
      'natural',
      'neural',
      'online',
    ]
  return voices
    .map((voice) => {
      const name = voice.name.toLowerCase()
      const voiceLang = voice.lang.toLowerCase()
      let score = 0
      const preferredIndex = preferredNames.findIndex((candidate) => name.includes(candidate))
      if (preferredIndex >= 0) score += 120 - preferredIndex * 6
      if (isRoboticVoice(name)) score -= 180
      if (!isHindi && name.includes('google')) score -= 90
      if (isHindi && name.includes('google')) score += 35
      if (voiceLang === lang.toLowerCase()) score += 80
      else if (voiceLang.startsWith(langPrefix)) score += 55
      else score -= 120
      if (name.includes('premium')) score += 45
      if (name.includes('natural')) score += 35
      if (name.includes('neural')) score += 35
      if (name.includes('online')) score += 20
      if (name.includes('microsoft')) score += 18
      if (!isHindi && name.includes('male')) score += 12
      if (voice.default) score += 5
      return { voice, score }
    })
    .sort((a, b) => b.score - a.score)[0]?.voice
}

function isRoboticVoice(name: string): boolean {
  const normalized = name.toLowerCase()
  return ['espeak', 'flite', 'festival', 'compact', 'default'].some((bad) => normalized.includes(bad))
}

function getSpeechLanguage(text: string, fallback: string): string {
  if (/[\u0900-\u097F]/.test(text) || hasHinglish(text)) return 'hi-IN'
  return fallback || 'hi-IN'
}

function getSpeechRate(lang: string, rate?: number): number {
  if (lang.toLowerCase().startsWith('hi')) return Math.min(0.92, rate ?? 0.86)
  return rate ?? 0.86
}

function getSpeechPitch(lang: string, pitch?: number): number {
  if (lang.toLowerCase().startsWith('hi')) return Math.max(0.92, pitch ?? 0.92)
  return pitch ?? 0.82
}

function hasHinglish(text: string): boolean {
  const normalized = text.toLowerCase()
  const words = [
    'hai', 'hain', 'he', 'nahi', 'nhi', 'nahin', 'kya', 'kaise', 'kaisa',
    'mujhe', 'muje', 'mera', 'meri', 'mere', 'aap', 'tum', 'kar', 'karo',
    'lag', 'raha', 'rahi', 'theek', 'thik', 'sahi', 'batao', 'chahiye',
  ]
  return words.filter((word) => new RegExp(`\\b${word}\\b`).test(normalized)).length >= 2
}
