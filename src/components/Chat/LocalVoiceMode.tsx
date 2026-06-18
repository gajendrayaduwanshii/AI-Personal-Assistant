import { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Mic, MicOff, X, Volume2, Radio, Brain, Zap, Wifi, WifiOff } from 'lucide-react'
import { speak, stopSpeaking } from '../../utils/tts'

interface ConversationRule {
  keywords: string[]
  phrases: string[]
  replies: string[]
}

interface HistoryItem {
  user: string
  assistant: string
  source: 'instant' | 'ai' | 'offline'
}

interface Props {
  voiceLanguage?: string
  voiceName?: string
  voiceRate?: number
  voicePitch?: number
  userName?: string
  onClose: () => void
}

type ModeState = 'loading' | 'listening' | 'thinking' | 'speaking' | 'error'

const FAST_SERVER = 'http://127.0.0.1:8765'

// Proactive messages — assistant breaks silence on its own
const PROACTIVE_POOL = [
  // Wellness
  (n: string) => `${n}, paani piya? Thodi der mein ek glass zaroor piyo! 💧`,
  (n: string) => `Hey ${n}! Aankhein thak gayi hongi — 20 second door dekho, rest do!`,
  (n: string) => `${n} bhai, seedha baitho! Posture check karo ek baar. 🧘`,
  (n: string) => `Ek deep breath lo ${n}. Naak se andar, mooh se bahar. Feel better? 😌`,
  (n: string) => `${n}, last mein kab uthke chale the? Legs ko thoda stretch chahiye!`,
  // Work / Focus
  (n: string) => `${n}, kya chal raha hai kaam mein? Kuch help chahiye mujhse?`,
  (n: string) => `Pomodoro lagaun ${n}? 25 minute focus, phir 5 minute break! 🍅`,
  (n: string) => `${n}, aaj kitna kaam ho gaya? Progress track karo — motivated rahoge!`,
  (n: string) => `Hey ${n}! Ek kaam ek dum finish karne ke baad dusra shuru karo — multitasking productivity kill karta hai.`,
  // Motivation
  (n: string) => `${n}, remember — consistency beats perfection. Bas karte raho! 💪`,
  (n: string) => `Aaj bhi ek dum shandaar kaam kar rahe ho ${n}! Keep it up 🔥`,
  (n: string) => `${n}, chhoti chhoti wins celebrate karo — ye journey hai, destination nahi!`,
  // Time-based check-ins
  (n: string) => `${n}, khaana khaya? Energy level maintain karna important hai!`,
  (n: string) => `${n}, thoda mood kaisa hai? Batao mujhe — main sun raha hoon!`,
  (n: string) => `Hey ${n}! Aaj kuch naya seekha? Har din kuch naya milna chahiye!`,
  // Fun / Light
  (n: string) => `${n}, ek baat batao — aaj ki sabse achi cheez kya hui abhi tak?`,
  (n: string) => `${n} bhai, coffee ya paani? Dono zaroori hain — balance maintain karo! ☕💧`,
  (n: string) => `Oye ${n}! Main yahan hoon — kuch poochho, kuch batao, ya bas baat karo!`,
]

function pickProactive(userName: string): string {
  const fn = PROACTIVE_POOL[Math.floor(Math.random() * PROACTIVE_POOL.length)]
  return fn(userName)
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim()
}

function scoreRule(rule: ConversationRule, normalizedText: string): number {
  let score = 0
  for (const phrase of rule.phrases ?? []) {
    const np = normalize(phrase)
    if (np && normalizedText.includes(np)) score += 12
  }
  for (const kw of rule.keywords ?? []) {
    const nk = normalize(kw)
    if (!nk) continue
    if (normalizedText === nk) score += 10
    else if (normalizedText.includes(nk)) score += nk.includes(' ') ? 8 : 4
  }
  return score
}

export function LocalVoiceMode({ voiceLanguage, voiceName, voiceRate, voicePitch, userName = 'User', onClose }: Props) {
  const [modeState, setModeState] = useState<ModeState>('loading')
  const [transcript, setTranscript] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [ruleCount, setRuleCount] = useState(0)
  const [serverOnline, setServerOnline] = useState<boolean | null>(null)
  const [lastSource, setLastSource] = useState<HistoryItem['source']>('instant')

  const isMounted = useRef(true)
  const stateRef = useRef<ModeState>('loading')
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const bankRulesRef = useRef<ConversationRule[]>([])
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const proactiveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const startFnRef = useRef<() => void>(() => {})
  const userNameRef = useRef(userName)
  // How often to proactively speak (ms). 90s default — feels natural in voice mode
  const PROACTIVE_INTERVAL = 90_000

  const speechLang = voiceLanguage?.startsWith('hi') ? 'hi-IN' : voiceLanguage || 'en-IN'
  const recognitionLang = voiceLanguage?.startsWith('hi') ? 'hi-IN' : 'en-IN'

  useEffect(() => { userNameRef.current = userName }, [userName])

  const setState2 = (s: ModeState) => {
    stateRef.current = s
    setModeState(s)
  }

  // ── Local JSON keyword match (instant, 0ms) ─────────────────────────────────
  const findLocalReply = (userText: string): string | null => {
    const rules = bankRulesRef.current
    if (!rules.length) return null
    const normalized = normalize(userText)
    let bestScore = 0
    let bestRule: ConversationRule | null = null
    for (const rule of rules) {
      const s = scoreRule(rule, normalized)
      if (s > bestScore) { bestScore = s; bestRule = rule }
    }
    if (bestScore < 4 || !bestRule) return null
    const replies = bestRule.replies
    const reply = replies[Math.floor(Math.random() * replies.length)]
    return reply.replace(/{userName}/g, userNameRef.current)
  }

  // ── Python fast server (JSON match + cache + Ollama AI) ─────────────────────
  const callServer = async (text: string): Promise<string | null> => {
    try {
      const res = await fetch(`${FAST_SERVER}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          settings: {
            name: userNameRef.current,
            language: 'hinglish',
            aiProvider: 'ollama',
            model: 'qwen2.5:1.5b',
            ollamaBaseUrl: 'http://localhost:11434',
          },
        }),
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) return null
      const data = await res.json()
      return data.success && data.message ? data.message : null
    } catch {
      return null
    }
  }

  // ── Main response resolver (3-tier) ─────────────────────────────────────────
  const getResponse = async (text: string): Promise<{ reply: string; source: HistoryItem['source'] }> => {
    // Tier 1: Local keyword match (0ms)
    const local = findLocalReply(text)
    if (local) return { reply: local, source: 'instant' }

    // Tier 2: Python server (JSON match server-side + LRU cache + AI)
    if (serverOnline !== false) {
      const ai = await callServer(text)
      if (ai) {
        setServerOnline(true)
        return { reply: ai, source: 'ai' }
      }
      setServerOnline(false)
    }

    // Tier 3: Offline fallback
    return {
      reply: `${userNameRef.current}, AI server nahi chal raha. Simple sawaal pooch sakte ho — wellness, paani, time, etc.`,
      source: 'offline',
    }
  }

  // ── Text to Speech (via shared helper — chrome.tts → SpeechSynthesis) ──────
  const speakText = (text: string, onDone?: () => void) => {
    speak(text, { lang: speechLang, rate: voiceRate ?? 0.9, pitch: voicePitch ?? 1.0, voiceName }, onDone)
  }

  // ── Proactive speaking — assistant breaks silence on its own ────────────────
  const clearProactive = () => {
    if (proactiveTimer.current) { clearTimeout(proactiveTimer.current); proactiveTimer.current = null }
  }

  const scheduleProactive = () => {
    clearProactive()
    proactiveTimer.current = setTimeout(() => {
      if (!isMounted.current) return
      if (stateRef.current !== 'listening') return // don't interrupt
      const msg = pickProactive(userNameRef.current)
      // Pause recognition so mic doesn't pick up our own voice
      if (recognitionRef.current) { try { recognitionRef.current.abort() } catch {} recognitionRef.current = null }
      setHistory(prev => [...prev.slice(-5), { user: '', assistant: msg, source: 'instant' }])
      setState2('speaking')
      speakText(msg, () => {
        if (isMounted.current) {
          restartTimer.current = setTimeout(() => startFnRef.current(), 600)
        }
      })
    }, PROACTIVE_INTERVAL)
  }

  // ── Voice recognition ───────────────────────────────────────────────────────
  const startListening = () => {
    if (!isMounted.current) return
    if (restartTimer.current) { clearTimeout(restartTimer.current); restartTimer.current = null }
    if (recognitionRef.current) {
      try { recognitionRef.current.abort() } catch {}
      recognitionRef.current = null
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: typeof SpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: typeof SpeechRecognition }).webkitSpeechRecognition

    if (!SpeechRec) {
      setState2('error')
      setErrorMsg('Voice recognition not supported in this browser.')
      return
    }

    const rec = new SpeechRec()
    rec.continuous = false
    rec.interimResults = true
    rec.lang = recognitionLang
    rec.maxAlternatives = 3

    rec.onstart = () => {
      if (!isMounted.current) return
      setState2('listening')
      setTranscript('')
      scheduleProactive() // start countdown — if user stays silent, assistant speaks
    }

    rec.onresult = (event) => {
      if (!isMounted.current) return
      const last = event.results[event.results.length - 1]
      const text = last[0].transcript.trim()
      if (!last.isFinal) { setTranscript(text); return }
      if (!text) { restartTimer.current = setTimeout(() => startFnRef.current(), 300); return }

      clearProactive() // user spoke — cancel proactive timer
      setState2('thinking')
      setTranscript(text)

      // Get response async — local instant or AI
      getResponse(text).then(({ reply, source }) => {
        if (!isMounted.current) return
        setLastSource(source)
        setHistory(prev => [...prev.slice(-5), { user: text, assistant: reply, source }])
        setState2('speaking')
        speakText(reply, () => {
          if (isMounted.current) {
            restartTimer.current = setTimeout(() => startFnRef.current(), 700)
          }
        })
      })
    }

    rec.onerror = (event) => {
      if (!isMounted.current) return
      if (event.error === 'not-allowed') {
        setState2('error')
        setErrorMsg('Mic blocked. Please allow microphone access.')
        return
      }
      restartTimer.current = setTimeout(() => startFnRef.current(), 1000)
    }

    rec.onend = () => {
      if (!isMounted.current) return
      if (stateRef.current === 'listening') {
        restartTimer.current = setTimeout(() => startFnRef.current(), 400)
      }
    }

    recognitionRef.current = rec
    try { rec.start() } catch {
      setState2('error')
      setErrorMsg('Could not start voice recognition.')
    }
  }

  useEffect(() => { startFnRef.current = startListening })

  useEffect(() => {
    isMounted.current = true
    const load = async () => {
      try {
        const url = chrome.runtime.getURL('assistant-conversations.json')
        const res = await fetch(url)
        const data = await res.json()
        bankRulesRef.current = data.rules ?? []
        setRuleCount(data.rules?.length ?? 0)
      } catch {
        // No JSON bank - will rely on server only
      }
      // Check server status
      try {
        const res = await fetch(`${FAST_SERVER}/api/health`, { signal: AbortSignal.timeout(1000) })
        setServerOnline(res.ok)
      } catch {
        setServerOnline(false)
      }
      startFnRef.current()
    }
    load()
    return () => {
      isMounted.current = false
      if (restartTimer.current) clearTimeout(restartTimer.current)
      if (proactiveTimer.current) clearTimeout(proactiveTimer.current)
      if (recognitionRef.current) { try { recognitionRef.current.abort() } catch {} }
      stopSpeaking()
    }
  }, [])

  const isListening = modeState === 'listening'
  const isThinking = modeState === 'thinking'
  const isSpeaking = modeState === 'speaking'
  const isError = modeState === 'error'

  const stateLabel: Record<ModeState, string> = {
    loading: 'Starting...',
    listening: 'Sun raha hoon...',
    thinking: lastSource === 'instant' ? 'Instant reply...' : 'AI se pooch raha hoon...',
    speaking: 'Bol raha hoon...',
    error: 'Kuch gadbad ho gayi',
  }

  const sourceLabel: Record<HistoryItem['source'], string> = {
    instant: '⚡ Instant',
    ai: '🤖 AI',
    offline: '📴 Offline',
  }

  return (
    <motion.div
      className="absolute inset-0 z-50 bg-ai-personal-assistant-dark/98 backdrop-blur-md flex flex-col items-center justify-between py-5 px-4 rounded-xl overflow-hidden"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.18 }}
    >
      {/* Header */}
      <div className="w-full flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Radio size={11} className="text-ai-personal-assistant-primary animate-pulse" />
          <span className="text-ai-personal-assistant-text text-xs font-semibold">AI Voice Assistant</span>
          <div className="flex items-center gap-1">
            {serverOnline === true && (
              <span className="flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded-full bg-ai-personal-assistant-success/20 text-ai-personal-assistant-success border border-ai-personal-assistant-success/30">
                <Wifi size={7} /> AI On
              </span>
            )}
            {serverOnline === false && (
              <span className="flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded-full bg-ai-personal-assistant-danger/10 text-ai-personal-assistant-danger border border-ai-personal-assistant-danger/20">
                <WifiOff size={7} /> Offline
              </span>
            )}
            {ruleCount > 0 && (
              <span className="flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded-full bg-ai-personal-assistant-primary/20 text-ai-personal-assistant-primary border border-ai-personal-assistant-primary/30">
                <Zap size={7} /> {ruleCount}
              </span>
            )}
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-full bg-ai-personal-assistant-card/60 flex items-center justify-center text-ai-personal-assistant-muted hover:text-ai-personal-assistant-danger transition-colors"
        >
          <X size={13} />
        </button>
      </div>

      {/* Orb */}
      <div className="relative flex items-center justify-center my-2">
        {/* Listening ripples */}
        {isListening && [1, 2, 3].map(i => (
          <motion.div
            key={i}
            className="absolute rounded-full border border-ai-personal-assistant-success/20"
            style={{ width: 70 + i * 32, height: 70 + i * 32 }}
            animate={{ scale: [1, 1.22, 1], opacity: [0.8, 0, 0.8] }}
            transition={{ duration: 1.8, repeat: Infinity, delay: i * 0.42, ease: 'easeInOut' }}
          />
        ))}
        {/* Speaking ripples */}
        {isSpeaking && [1, 2, 3].map(i => (
          <motion.div
            key={i}
            className="absolute rounded-full border border-ai-personal-assistant-primary/20"
            style={{ width: 70 + i * 28, height: 70 + i * 28 }}
            animate={{ scale: [1, 1.18, 1], opacity: [0.7, 0, 0.7] }}
            transition={{ duration: 1.0, repeat: Infinity, delay: i * 0.28 }}
          />
        ))}
        {/* Thinking pulse */}
        {isThinking && (
          <motion.div
            className="absolute rounded-full border-2 border-ai-personal-assistant-accent/40"
            style={{ width: 84, height: 84 }}
            animate={{ opacity: [1, 0.3, 1] }}
            transition={{ duration: 0.7, repeat: Infinity }}
          />
        )}

        {/* Main orb */}
        <motion.div
          className={`w-20 h-20 rounded-full flex items-center justify-center transition-colors duration-300 ${
            isListening
              ? 'bg-ai-personal-assistant-success/15 border-2 border-ai-personal-assistant-success/60 shadow-xl shadow-ai-personal-assistant-success/20'
              : isSpeaking
              ? 'bg-ai-personal-assistant-primary/15 border-2 border-ai-personal-assistant-primary/60 shadow-xl shadow-ai-personal-assistant-primary/20'
              : isThinking
              ? 'bg-ai-personal-assistant-accent/15 border-2 border-ai-personal-assistant-accent/60 shadow-xl shadow-ai-personal-assistant-accent/20'
              : isError
              ? 'bg-ai-personal-assistant-danger/15 border-2 border-ai-personal-assistant-danger/60'
              : 'bg-ai-personal-assistant-card border-2 border-ai-personal-assistant-border/30'
          }`}
          animate={isListening ? { scale: [1, 1.06, 1] } : { scale: 1 }}
          transition={{ duration: 1.3, repeat: isListening ? Infinity : 0, ease: 'easeInOut' }}
        >
          <AnimatePresence mode="wait">
            {isSpeaking ? (
              <motion.div key="sp" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                <Volume2 size={30} className="text-ai-personal-assistant-primary" />
              </motion.div>
            ) : isThinking ? (
              <motion.div key="th" initial={{ scale: 0 }} animate={{ scale: 1, rotate: [0, 360] }} exit={{ scale: 0 }}
                transition={{ rotate: { duration: 2, repeat: Infinity, ease: 'linear' } }}>
                <Brain size={30} className="text-ai-personal-assistant-accent" />
              </motion.div>
            ) : isError ? (
              <motion.div key="er" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                <MicOff size={30} className="text-ai-personal-assistant-danger" />
              </motion.div>
            ) : (
              <motion.div key="mc" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                <Mic size={30} className={isListening ? 'text-ai-personal-assistant-success' : 'text-ai-personal-assistant-muted'} />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* State label */}
      <AnimatePresence mode="wait">
        <motion.div
          key={modeState}
          className={`text-sm font-semibold text-center ${
            isListening ? 'text-ai-personal-assistant-success' :
            isSpeaking ? 'text-ai-personal-assistant-primary' :
            isThinking ? 'text-ai-personal-assistant-accent' :
            isError ? 'text-ai-personal-assistant-danger' :
            'text-ai-personal-assistant-muted'
          }`}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.15 }}
        >
          {stateLabel[modeState]}
        </motion.div>
      </AnimatePresence>

      {/* Interim transcript */}
      <AnimatePresence>
        {transcript && (isListening || isThinking) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="text-[11px] text-ai-personal-assistant-muted/80 text-center max-w-[210px] italic"
          >
            "{transcript}"
          </motion.div>
        )}
      </AnimatePresence>

      {/* Conversation history */}
      <div className="w-full space-y-2 max-h-44 overflow-y-auto flex-1 py-1">
        {!history.length && !isError && modeState !== 'loading' && (
          <p className="text-center text-[10px] text-ai-personal-assistant-muted/40 py-3">
            Kuch bolo — main sun raha hoon 👂
          </p>
        )}

        <AnimatePresence initial={false}>
          {history.map((item, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-1"
            >
              {/* User bubble — hidden for proactive messages */}
              {item.user && (
                <div className="flex justify-end">
                  <span className="inline-block bg-ai-personal-assistant-card/80 border border-ai-personal-assistant-border/30 rounded-xl rounded-tr-sm px-2.5 py-1.5 text-[10px] text-ai-personal-assistant-text max-w-[88%]">
                    🎤 {item.user}
                  </span>
                </div>
              )}
              {/* Assistant bubble */}
              <div className="flex justify-start items-end gap-1">
                <span className={`inline-block rounded-xl rounded-tl-sm px-2.5 py-1.5 text-[10px] text-ai-personal-assistant-text max-w-[88%] ${
                  item.user
                    ? 'bg-ai-personal-assistant-primary/10 border border-ai-personal-assistant-primary/25'
                    : 'bg-ai-personal-assistant-accent/10 border border-ai-personal-assistant-accent/25'
                }`}>
                  {item.user ? '✨' : '💬'} {item.assistant}
                </span>
                <span className="text-[8px] text-ai-personal-assistant-muted/40 flex-shrink-0">
                  {item.user ? sourceLabel[item.source] : '🔔 proactive'}
                </span>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {isError && errorMsg && (
          <div className="bg-ai-personal-assistant-danger/10 border border-ai-personal-assistant-danger/30 rounded-lg px-3 py-2 text-[10px] text-ai-personal-assistant-danger text-center">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Footer hint */}
      <div className="text-[9px] text-ai-personal-assistant-muted/40 text-center">
        {serverOnline
          ? '⚡ Instant replies + 🤖 AI for hard questions'
          : '⚡ Instant replies only • Python server nahi chal raha'}
      </div>
    </motion.div>
  )
}
