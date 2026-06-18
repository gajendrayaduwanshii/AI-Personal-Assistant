// Self-contained content script — NO external chunk imports
// Inlines all helpers so content.js is 100% standalone

// ─── Inline sendMessage (no import needed) ───────────────────────────────────
async function sendMsg<T = unknown>(
  type: string,
  payload?: Record<string, unknown>
): Promise<{ success: boolean; data?: T; error?: string }> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type, payload }, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message })
          return
        }
        resolve(response ?? { success: false, error: 'Background did not respond' })
      })
    } catch (error) {
      resolve({ success: false, error: error instanceof Error ? error.message : String(error) })
    }
  })
}

function fmtDuration(ms: number): string {
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

// ─── State ────────────────────────────────────────────────────────────────────
let isExpanded = false
let continuousMinutes = 0
let currentIdleState = 'active'
let notifCount = 0
let mainBtn: HTMLElement
let panelEl: HTMLElement | null = null
let badgeEl: HTMLElement | null = null
let isSending = false
let wrapEl: HTMLElement
let extensionEnabled = true
let voiceEnabled = true
let alwaysListenEnabled = false
let voiceLanguage = 'en-US'
let voiceName = ''
let voiceRate = 0.9
let voicePitch = 1.0
let userName = 'User'

// ─── Background TTS relay (content scripts cannot call chrome.tts directly) ───
// Maps requestId → completion callback so TTS_DONE message triggers the right one
const _ttsDoneCallbacks = new Map<string, () => void>()
const _ttsFallbackCallbacks = new Map<string, () => void>()

chrome.runtime.onMessage.addListener((msg: { type: string; payload?: Record<string, unknown> }) => {
  if (msg.type === 'TTS_DONE') {
    const id = msg.payload?.requestId as string
    const cb = _ttsDoneCallbacks.get(id)
    if (cb) { _ttsDoneCallbacks.delete(id); _ttsFallbackCallbacks.delete(id); cb() }
    return
  }
  if (msg.type === 'TTS_FALLBACK') {
    const id = msg.payload?.requestId as string
    const fb = _ttsFallbackCallbacks.get(id)
    if (fb) { _ttsDoneCallbacks.delete(id); _ttsFallbackCallbacks.delete(id); fb() }
  }
})

function speakViaBackground(
  text: string, lang: string, rate: number, pitch: number,
  vName: string, onDone: () => void, onFallback: () => void,
): void {
  const requestId = `tts_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  _ttsDoneCallbacks.set(requestId, onDone)
  _ttsFallbackCallbacks.set(requestId, onFallback)
  // Safety timeout: if background never responds, still complete
  const safetyMs = Math.max(5000, text.length * 90)
  const safetyTimer = window.setTimeout(() => {
    _ttsDoneCallbacks.delete(requestId)
    _ttsFallbackCallbacks.delete(requestId)
    onDone()
  }, safetyMs)
  _ttsDoneCallbacks.set(requestId, () => { clearTimeout(safetyTimer); onDone() })
  chrome.runtime.sendMessage(
    { type: 'TTS_SPEAK', payload: { text, lang, rate, pitch, voiceName: vName, requestId } },
    (res) => {
      if (chrome.runtime.lastError || !res?.success) {
        clearTimeout(safetyTimer)
        _ttsDoneCallbacks.delete(requestId)
        _ttsFallbackCallbacks.delete(requestId)
        onFallback() // background not available, use Web Speech
      }
    },
  )
}

// Pre-load Web Speech voices (they arrive async on first call)
let _cachedVoices: SpeechSynthesisVoice[] = []
if (typeof window !== 'undefined' && window.speechSynthesis) {
  const loadVoices = () => { _cachedVoices = window.speechSynthesis.getVoices() }
  loadVoices()
  window.speechSynthesis.addEventListener('voiceschanged', loadVoices)
}

// ─── Python fast server ───────────────────────────────────────────────────────
const FAST_SERVER = 'http://127.0.0.1:8765'
let fastServerAvailable: boolean | null = null
let fastServerCheckedAt = 0

async function callFastServer(userText: string): Promise<AssistantResponseMeta | null> {
  // Skip if server was recently confirmed down
  if (fastServerAvailable === false && Date.now() - fastServerCheckedAt < 30000) return null
  try {
    const res = await fetch(`${FAST_SERVER}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: userText,
        settings: {
          name: getAssistantUserName(),
          language: 'en',
          aiProvider: 'ollama',
          model: 'qwen2.5:1.5b',
          ollamaBaseUrl: 'http://localhost:11434',
        },
      }),
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) { fastServerAvailable = false; fastServerCheckedAt = Date.now(); return null }
    const data = await res.json()
    fastServerAvailable = true
    if (data.success && data.message) {
      return { ...createAssistantMetadata(userText, data.message), source: data.source === 'json' ? 'json' : 'ai' }
    }
    return null
  } catch {
    fastServerAvailable = false
    fastServerCheckedAt = Date.now()
    return null
  }
}

// ─── AI-generated dynamic messages — straight to Ollama, no JSON match ────────
async function generateDynamicMessage(prompt: string): Promise<string | null> {
  if (fastServerAvailable === false && Date.now() - fastServerCheckedAt < 30_000) return null
  try {
    const res = await fetch(`${FAST_SERVER}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        settings: { aiProvider: 'ollama', model: 'qwen2.5:1.5b', ollamaBaseUrl: 'http://localhost:11434' },
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return null
    const data = await res.json()
    fastServerAvailable = true
    return data.success && data.message ? String(data.message).trim() : null
  } catch {
    fastServerAvailable = false
    fastServerCheckedAt = Date.now()
    return null
  }
}

// Prefetch cache — next message is generated during the idle gap so it's instant on delivery
let prefetchedProactive: string | null = null
let isPrefetchingProactive = false
const prefetchedReminders: Partial<Record<'water' | 'break' | 'lunch' | 'evening', string>> = {}
const isPrefetchingReminder: Partial<Record<'water' | 'break' | 'lunch' | 'evening', boolean>> = {}

async function prefetchNextProactiveMessage(): Promise<void> {
  if (isPrefetchingProactive) return
  isPrefetchingProactive = true
  const name = getAssistantUserName()
  const h = new Date().getHours()
  const t = `${h % 12 || 12}${h < 12 ? 'AM' : 'PM'}`
  const prompt = `Write a single professional wellness or productivity check-in message for ${name}. Time: ${t}. Pick ONE topic: hydration, posture, eye rest, focus, breaks, nutrition, or motivation. Max 2 sentences. Output the message only, no quotes.`
  const msg = await generateDynamicMessage(prompt)
  prefetchedProactive = msg ? msg : null
  isPrefetchingProactive = false
}

async function prefetchNextReminder(topic: 'water' | 'break' | 'lunch' | 'evening'): Promise<void> {
  if (isPrefetchingReminder[topic]) return
  isPrefetchingReminder[topic] = true
  const name = getAssistantUserName()
  const h = new Date().getHours()
  const t = `${h % 12 || 12}:${String(new Date().getMinutes()).padStart(2, '0')}${h < 12 ? 'AM' : 'PM'}`
  const map: Record<string, string> = {
    water:   `Write a professional 1-sentence reminder for ${name} to drink water. Time: ${t}. Unique and specific. No quotes.`,
    break:   `Write a professional 1-sentence reminder for ${name} to take a short work break. Time: ${t}. Caring and direct. No quotes.`,
    lunch:   `Write a professional 1-sentence reminder for ${name} to have lunch. Time: ${t}. Warm and concise. No quotes.`,
    evening: `Write a professional 1-sentence evening check-in question for ${name} about their day. Time: ${t}. No quotes.`,
  }
  const msg = await generateDynamicMessage(map[topic])
  if (msg) prefetchedReminders[topic] = msg
  isPrefetchingReminder[topic] = false
}

// ─── Proactive fallback pool (used when AI is unavailable) ───────────────────
const PROACTIVE_MESSAGES = [
  (n: string) => `${n}, a quick reminder to stay hydrated. Have you had water in the last hour?`,
  (n: string) => `${n}, consider resting your eyes for 20 seconds by looking at something distant.`,
  (n: string) => `${n}, check your posture. Sitting upright reduces fatigue significantly.`,
  (n: string) => `Take a slow, deep breath, ${n}. It helps reset your focus and reduce stress.`,
  (n: string) => `${n}, how is your work progressing? Let me know if I can assist with anything.`,
  (n: string) => `Would you like to start a Pomodoro session, ${n}? Twenty-five minutes of focused work, then a break.`,
  (n: string) => `${n}, consistency matters more than perfection. You are doing better than you think.`,
  (n: string) => `You are making solid progress today, ${n}. Keep that momentum going.`,
  (n: string) => `${n}, have you had a proper meal today? Nutrition directly affects your cognitive performance.`,
  (n: string) => `${n}, how are you feeling right now? I am here and ready to help if needed.`,
  (n: string) => `${n}, when did you last stand up and walk around? Even two minutes helps circulation.`,
  (n: string) => `${n}, what is the one task you most need to complete today? Let us focus on that.`,
  (n: string) => `${n}, avoid multitasking if you can. Single-task focus produces better results.`,
  (n: string) => `${n}, is there anything blocking your progress right now? I can help you think it through.`,
  (n: string) => `${n}, take a moment to acknowledge what you have already accomplished today. It matters.`,
  (n: string) => `${n}, your energy levels fluctuate throughout the day. How are you feeling right now?`,
  (n: string) => `${n}, a brief mental reset can improve your next hour of work. Shall we take a short pause?`,
  (n: string) => `${n}, staying organised reduces stress. Is your workspace and task list in good order?`,
  (n: string) => `${n}, you have been working hard. What is the next priority on your list?`,
  (n: string) => `${n}, small consistent actions lead to big results. What small step can you take right now?`,
]
// Prevent the same proactive message from repeating back-to-back
const proactiveLastIndexes: number[] = []
let proactiveTalkTimer: number | null = null

// Pick a random index avoiding the last N picks (no back-to-back repeats)
function pickUniqueIndex(poolSize: number, recentIndexes: number[], avoidCount = 3): number {
  let idx: number
  let attempts = 0
  do {
    idx = Math.floor(Math.random() * poolSize)
    attempts++
  } while (recentIndexes.includes(idx) && attempts < 20)
  recentIndexes.push(idx)
  if (recentIndexes.length > avoidCount) recentIndexes.shift()
  return idx
}

function scheduleProactiveTalks(): void {
  if (proactiveTalkTimer) return
  // Warm up first prefetch immediately so the very first proactive message is AI-generated
  void prefetchNextProactiveMessage()
  proactiveTalkTimer = window.setInterval(() => {
    if (!proactiveAssistantEnabled || assistantIsSpeaking || assistantIsListening || assistantWaitingForAnswer) return
    const name = getAssistantUserName()
    // Use prefetched AI message if ready (instant) — else fall back to static pool
    let msg: string
    if (prefetchedProactive) {
      msg = prefetchedProactive
      prefetchedProactive = null
    } else {
      const idx = pickUniqueIndex(PROACTIVE_MESSAGES.length, proactiveLastIndexes, 4)
      msg = PROACTIVE_MESSAGES[idx](name)
    }
    assistantWaitingForAnswer = true
    speakAssistant(msg, { assistantReply: msg, intent: 'reminder', emotion: 'happy',
      bubbleText: msg, bubbleType: 'info' })
    // Start generating next message in background during the idle 90s gap — it'll be ready instantly next time
    void prefetchNextProactiveMessage()
  }, 90_000)
}

type AssistantVisualState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'happy' | 'alert' | 'warn'
type AssistantGesture = 'wave' | 'nod' | 'shake' | 'think' | 'happy' | 'alert' | 'explain' | 'listen' | 'speak' | 'idle'
type AssistantIntent = 'greeting' | 'positive' | 'negative' | 'question' | 'reminder' | 'warning' | 'explaining' | 'thinking' | 'goodbye' | 'success' | 'unknown'
type AssistantGestureContext = {
  userText?: string
  assistantReply?: string
  intent?: AssistantIntent
  emotion?: 'happy' | 'alert' | 'neutral' | 'thinking'
  bubbleText?: string
  bubbleType?: AssistantBubbleType
}
type AssistantResponseMeta = {
  reply: string
  emotion: 'happy' | 'alert' | 'neutral' | 'thinking'
  gesture: AssistantGesture
  state: AssistantVisualState
  intent: AssistantIntent
  source?: 'ai' | 'json' | 'local'
  agentUsed?: string
  error?: string
}
type AssistantConversationRule = {
  id: string
  intent: AssistantIntent
  emotion: AssistantResponseMeta['emotion']
  gesture: AssistantGesture
  state: AssistantVisualState
  keywords?: string[]
  phrases?: string[]
  replies: string[]
}
type AssistantConversationBank = {
  version: number
  defaultReply: AssistantResponseMeta
  rules: AssistantConversationRule[]
}
type AssistantBubbleType = 'info' | 'user' | 'happy' | 'alert' | 'listening'

const gestureConfig: Record<string, AssistantGesture> = {
  greeting: 'wave',
  positive: 'nod',
  negative: 'shake',
  thinking: 'think',
  reminder: 'alert',
  success: 'happy',
  explanation: 'explain',
  goodbye: 'wave',
}

const gestureTiming: Record<AssistantGesture, number> = {
  wave: 1800,
  nod: 1200,
  shake: 1200,
  think: 2200,
  happy: 1500,
  alert: 1800,
  explain: 0,
  listen: 0,
  speak: 0,
  idle: 0,
}

let assistantBubbleEl: HTMLElement | null = null
let assistantBubbleTimer: number | null = null
let proactiveRecognition: SpeechRecognition | null = null
let proactiveAssistantEnabled = false
let assistantWaitingForAnswer = false
let assistantIsSpeaking = false
let assistantIsListening = false
let assistantHandlingVoiceResult = false
let assistantGestureTimer: number | null = null
let assistantConversationBank: AssistantConversationBank | null = null
let assistantConversationBankPromise: Promise<AssistantConversationBank | null> | null = null
const assistantReminderTimers: number[] = []
const assistantLastReminderAt: Record<string, number> = {}
const ASSISTANT_GREETING_STORAGE_KEY = 'assistantLastSpokenGreetingAt'
const ASSISTANT_PAGE_TOAST_STORAGE_KEY = 'assistantLastPageToastAt'
const ASSISTANT_GREETING_GAP_MS = 30 * 60 * 1000
const ASSISTANT_PAGE_TOAST_GAP_MS = 15 * 60 * 1000

// ─── CSS ─────────────────────────────────────────────────────────────────────
const CSS = `
#ai-personal-assistant-root * { box-sizing:border-box; font-family:Inter,system-ui,sans-serif; margin:0; padding:0; }

@keyframes jv-pulse {
  0%,100% { box-shadow:0 0 14px #00d4ff66,0 0 28px #00d4ff33,0 4px 18px #0008; }
  50%      { box-shadow:0 0 28px #00d4ffaa,0 0 56px #00d4ff55,0 4px 18px #0008; }
}
@keyframes jv-ring  { 100% { transform:scale(2.3); opacity:0; } }
@keyframes jv-wave  { 0%,100% { height:5px; } 50% { height:22px; } }
@keyframes jv-spin  { to { transform:rotate(360deg); } }
@keyframes jv-in    { from { opacity:0; transform:translateY(14px) scale(.9); } to { opacity:1; transform:none; } }
@keyframes jv-toast { from { opacity:0; transform:translateX(20px); } to { opacity:1; transform:none; } }
@keyframes jv-blink { 0%,100% { opacity:.5; } 50% { opacity:1; } }
@keyframes jv-breathe { 0%,100% { transform:scaleY(1); } 50% { transform:scaleY(1.04); } }
@keyframes jv-scan  {
  0%   { stroke-dashoffset:120; opacity:.7; }
  100% { stroke-dashoffset:-120; opacity:0; }
}
@keyframes jv-float { 0%,100% { transform:translateY(0); } 50% { transform:translateY(-2px); } }
@keyframes jv-glow-head {
  0%,100% { filter:drop-shadow(0 0 3px #00d4ff99); }
  50%      { filter:drop-shadow(0 0 8px #00d4ffdd); }
}

#ai-personal-assistant-root {
  position:fixed!important; bottom:22px!important; right:22px!important;
  z-index:2147483647!important; pointer-events:none!important;
}
.jv { pointer-events:all; display:flex; flex-direction:column; align-items:flex-end; gap:10px; }

/* ── Main button ── */
.jv-btn {
  width:142px; height:218px; border-radius:50%;
  background:transparent;
  border:0; cursor:pointer;
  display:flex; align-items:center; justify-content:center;
  animation:none;
  transition:transform .18s; position:relative; user-select:none;
  overflow:visible; perspective:620px;
}
.jv-btn:hover  { transform:scale(1.08); }
.jv-btn:active { transform:scale(.93); }
.jv-btn.warn   { animation:none; }
.jv-btn::before {
  content:''; position:absolute; left:50%; top:50%; width:142px; height:192px;
  transform:translate(-50%,-48%); border-radius:50%;
  background:radial-gradient(ellipse at center,#00d4ff28 0%,#00d4ff10 36%,transparent 70%);
  filter:blur(12px); opacity:.85; pointer-events:none;
}
.jv-btn::after {
  content:''; position:absolute; left:50%; bottom:4px; width:92px; height:18px;
  transform:translateX(-50%); border-radius:50%;
  background:radial-gradient(ellipse at center,#000c 0%,#0006 42%,transparent 72%);
  filter:blur(4px); pointer-events:none;
}

/* clock label under button */
.jv-clock {
  text-align:center; font-size:9px; font-family:monospace;
  color:#00d4ffaa; margin-top:2px; animation:jv-blink 2s ease-in-out infinite;
  letter-spacing:.5px;
}

.jv-ring { display:none; }
.jv-badge {
  position:absolute; top:26px; right:22px;
  width:18px; height:18px; border-radius:50%;
  background:#ef4444; border:2px solid #050b14;
  color:#fff; font-size:9px; font-weight:700;
  display:flex; align-items:center; justify-content:center;
}
.jv-waves { display:flex; align-items:center; gap:3px; }
.jv-w { width:3px; border-radius:2px; background:#10b981; animation:jv-wave .5s ease-in-out infinite; }
.jv-w:nth-child(2) { animation-delay:.1s; }
.jv-w:nth-child(3) { animation-delay:.2s; }
.jv-w:nth-child(4) { animation-delay:.1s; }

/* ── Glossy 3D Robot Avatar ── */
@keyframes jv-robot-idle {
  0%,100% { transform:translateY(2px) rotateX(5deg) rotateY(-7deg); }
  50% { transform:translateY(-7px) rotateX(2deg) rotateY(7deg); }
}
@keyframes jv-robot-listen {
  0%,100% { transform:translateY(0) rotateZ(-1deg) scale(1); filter:drop-shadow(0 0 10px #10b98188); }
  50% { transform:translateY(-8px) rotateZ(1deg) scale(1.035); filter:drop-shadow(0 0 22px #10b981bb); }
}
@keyframes jv-robot-speak {
  0%,100% { transform:translateY(-2px) rotateY(-5deg); }
  25% { transform:translateY(-6px) rotateY(6deg); }
  50% { transform:translateY(-3px) rotateY(-2deg); }
  75% { transform:translateY(-7px) rotateY(5deg); }
}
@keyframes jv-robot-think {
  0%,100% { transform:translateY(0) rotateZ(-2deg); filter:drop-shadow(0 0 10px #f59e0b99); }
  50% { transform:translateY(-6px) rotateZ(2deg); filter:drop-shadow(0 0 26px #f59e0bdd); }
}
@keyframes jv-eye-blink { 0%,86%,100%{ transform:scaleY(1); } 91%{ transform:scaleY(.12); } }
@keyframes jv-eye-speak { 0%,100%{ transform:scaleY(.72) translateY(0); } 50%{ transform:scaleY(1.25) translateY(-1px); } }
@keyframes jv-smile-speak { 0%,100%{ width:22px;height:9px;opacity:.75; } 50%{ width:30px;height:13px;opacity:1; } }
@keyframes jv-arm-idle-l { 0%,100%{ transform:translateY(0) rotate(13deg); } 50%{ transform:translateY(-5px) rotate(4deg); } }
@keyframes jv-arm-idle-r { 0%,100%{ transform:translateY(-4px) rotate(-13deg); } 50%{ transform:translateY(2px) rotate(-4deg); } }
@keyframes jv-arm-listen-l { 0%,100%{ transform:translateY(0) rotate(-18deg) scale(1); } 50%{ transform:translateY(-10px) rotate(22deg) scale(1.05); } }
@keyframes jv-arm-listen-r { 0%,100%{ transform:translateY(-2px) rotate(18deg) scale(1); } 50%{ transform:translateY(-10px) rotate(-22deg) scale(1.05); } }
@keyframes jv-core-pulse { 0%,100%{ transform:translateX(-50%) scale(1); opacity:.88; } 50%{ transform:translateX(-50%) scale(1.28); opacity:1; } }
@keyframes jv-halo-pulse { 0%,100%{ opacity:.58; transform:translate(-50%,-50%) scale(.96); } 50%{ opacity:.95; transform:translate(-50%,-50%) scale(1.1); } }
@keyframes jv-thinking-scan { 0%{ transform:translateX(-130%); opacity:0; } 35%,70%{ opacity:1; } 100%{ transform:translateX(130%); opacity:0; } }
@keyframes jv-robot-happy { 0%,100%{ transform:translateY(0) scale(1); } 35%{ transform:translateY(-10px) scale(1.04); } 70%{ transform:translateY(-4px) scale(1.02); } }
@keyframes jv-robot-alert { 0%,100%{ transform:translateX(0) rotateZ(0); } 20%{ transform:translateX(-3px) rotateZ(-2deg); } 40%{ transform:translateX(3px) rotateZ(2deg); } 60%{ transform:translateX(-2px) rotateZ(-1deg); } 80%{ transform:translateX(2px) rotateZ(1deg); } }
@keyframes jv-gesture-wave-l { 0%,100%{ transform:translateY(0) rotate(13deg); } 20%{ transform:translateY(-14px) rotate(-36deg); } 42%{ transform:translateY(-15px) rotate(-8deg); } 64%{ transform:translateY(-14px) rotate(-38deg); } 82%{ transform:translateY(-8px) rotate(-14deg); } }
@keyframes jv-gesture-wave-r { 0%,100%{ transform:translateY(-4px) rotate(-13deg); } 20%{ transform:translateY(-12px) rotate(25deg); } 60%{ transform:translateY(-8px) rotate(8deg); } }
@keyframes jv-gesture-nod { 0%,100%{ transform:translateY(0) rotateX(5deg); } 30%{ transform:translateY(3px) rotateX(19deg); } 62%{ transform:translateY(-3px) rotateX(-7deg); } }
@keyframes jv-gesture-shake { 0%,100%{ transform:translateX(0) rotateZ(0); } 20%{ transform:translateX(-5px) rotateZ(-4deg); } 40%{ transform:translateX(5px) rotateZ(4deg); } 60%{ transform:translateX(-4px) rotateZ(-3deg); } 80%{ transform:translateX(4px) rotateZ(3deg); } }
@keyframes jv-gesture-explain-l { 0%,100%{ transform:translateY(0) rotate(13deg); } 33%{ transform:translateY(-8px) rotate(-18deg); } 66%{ transform:translateY(1px) rotate(24deg); } }
@keyframes jv-gesture-explain-r { 0%,100%{ transform:translateY(-4px) rotate(-13deg); } 33%{ transform:translateY(1px) rotate(-24deg); } 66%{ transform:translateY(-8px) rotate(18deg); } }

.jv-person {
  width:118px;height:176px;position:relative;z-index:2;
  transform-style:preserve-3d;
  animation:jv-robot-idle 4.2s ease-in-out infinite;
  filter:drop-shadow(0 18px 18px #0008);
}
.jv-btn[data-st="listening"] .jv-person { animation:jv-robot-listen 1.18s ease-in-out infinite; }
.jv-btn[data-st="speaking"] .jv-person { animation:jv-robot-speak .95s ease-in-out infinite; }
.jv-btn[data-st="thinking"] .jv-person,
.jv-btn.warn .jv-person { animation:jv-robot-think 1.25s ease-in-out infinite; }
.jv-btn[data-st="happy"] .jv-person { animation:jv-robot-happy .95s ease-in-out infinite; filter:drop-shadow(0 18px 18px #0008) drop-shadow(0 0 18px #10b981aa); }
.jv-btn[data-st="alert"] .jv-person { animation:jv-robot-alert .48s ease-in-out infinite; filter:drop-shadow(0 18px 18px #0008) drop-shadow(0 0 18px #ef4444aa); }
.jv-btn[data-gesture="wave"] .jv-arm-l { animation:jv-gesture-wave-l .9s ease-in-out infinite; }
.jv-btn[data-gesture="wave"] .jv-arm-r { animation:jv-gesture-wave-r 1.2s ease-in-out infinite; }
.jv-btn[data-gesture="nod"] .jv-head { animation:jv-gesture-nod .62s ease-in-out infinite; transform-origin:center bottom; }
.jv-btn[data-gesture="shake"] .jv-head { animation:jv-gesture-shake .52s ease-in-out infinite; }
.jv-btn[data-gesture="think"] .jv-face::after { animation:jv-thinking-scan .9s ease-in-out infinite; }
.jv-btn[data-gesture="think"] .jv-core { animation:jv-core-pulse .72s ease-in-out infinite; }
.jv-btn[data-gesture="happy"] .jv-person { animation:jv-robot-happy .85s ease-in-out infinite; filter:drop-shadow(0 18px 18px #0008) drop-shadow(0 0 18px #10b981aa); }
.jv-btn[data-gesture="alert"] .jv-person { animation:jv-robot-alert .42s ease-in-out infinite; filter:drop-shadow(0 18px 18px #0008) drop-shadow(0 0 18px #ef4444aa); }
.jv-btn[data-gesture="explain"] .jv-arm-l { animation:jv-gesture-explain-l 1.05s ease-in-out infinite; }
.jv-btn[data-gesture="explain"] .jv-arm-r { animation:jv-gesture-explain-r 1.05s ease-in-out infinite; }
.jv-btn[data-gesture="listen"] .jv-ring,
.jv-btn[data-gesture="speak"] .jv-ring {
  display:block;position:absolute;left:50%;top:45%;width:80px;height:80px;
  transform:translate(-50%,-50%);border:1px solid #00d4ff99;border-radius:50%;
  box-shadow:0 0 18px #00d4ff77;animation:jv-ring 1.25s ease-out infinite;
}

.jv-person::before {
  content:'';position:absolute;left:50%;top:47%;width:122px;height:150px;
  transform:translate(-50%,-50%);border-radius:50%;
  background:
    radial-gradient(ellipse at center,#00d4ff30 0%,#00d4ff12 42%,transparent 70%),
    conic-gradient(from 35deg,transparent,#ffffff26,transparent,#00d4ff38,transparent);
  filter:blur(8px);opacity:.76;animation:jv-halo-pulse 3s ease-in-out infinite;
  pointer-events:none;
}

.jv-head {
  position:absolute;left:50%;top:18px;width:78px;height:68px;
  transform:translateX(-50%) translateZ(36px);
  border-radius:36px 36px 31px 31px / 38px 38px 28px 28px;
  background:
    radial-gradient(circle at 28% 18%,#fff 0 9%,transparent 10%),
    radial-gradient(circle at 70% 82%,#aab7c9 0 8%,transparent 24%),
    linear-gradient(145deg,#ffffff 0%,#f4f8ff 34%,#d8e1ec 66%,#aeb9c7 100%);
  border:1px solid #ffffffcc;
  box-shadow:
    inset 9px 8px 15px #ffffffd9,
    inset -12px -14px 18px #8e9ba955,
    0 14px 24px #0009,
    0 0 20px #00d4ff3f;
  overflow:hidden;z-index:5;
}
.jv-head::before {
  content:'';position:absolute;left:10px;top:7px;width:46px;height:18px;
  border-radius:50%;background:linear-gradient(100deg,#ffffffdd,transparent);
  filter:blur(1px);opacity:.9;
}
.jv-head::after {
  content:'';position:absolute;right:7px;bottom:7px;width:20px;height:36px;
  border-radius:50%;background:linear-gradient(90deg,transparent,#65738422);
  filter:blur(1px);
}

.jv-face {
  position:absolute;left:50%;top:23px;width:58px;height:31px;
  transform:translateX(-50%) translateZ(42px);
  border-radius:18px 18px 20px 20px / 15px 15px 18px 18px;
  background:
    radial-gradient(circle at 50% 42%,#14374a 0%,#06111d 44%,#02060b 100%),
    linear-gradient(155deg,#111b27,#02060b 62%,#182432);
  border:1px solid #ffffff30;
  box-shadow:
    inset 0 2px 6px #ffffff18,
    inset 0 -8px 14px #000d,
    0 0 15px #00d4ff55;
  overflow:hidden;z-index:6;
}
.jv-face::before {
  content:'';position:absolute;left:-18px;top:2px;width:44px;height:10px;
  transform:rotate(-18deg);
  background:linear-gradient(90deg,transparent,#ffffff40,transparent);
  filter:blur(1px);
}
.jv-face::after {
  content:'';position:absolute;left:-35%;top:0;width:42%;height:100%;
  background:linear-gradient(90deg,transparent,#00d4ff44,transparent);
  opacity:0;
}

.jv-eye {
  position:absolute;top:11px;width:11px;height:8px;border-radius:9px;
  background:#76f2ff;
  box-shadow:0 0 7px #00d4ff,0 0 16px #00d4ffcc,0 0 28px #00d4ff88;
  animation:jv-eye-blink 5.2s ease-in-out infinite;
  transform-origin:center;
}
.jv-eye-l { left:14px; }
.jv-eye-r { right:14px; animation-delay:.18s; }
.jv-mouth {
  position:absolute;left:50%;bottom:6px;width:24px;height:10px;
  transform:translateX(-50%);
  border:2px solid #72f4ff;border-top:0;border-radius:0 0 18px 18px;
  box-shadow:0 0 7px #00d4ff,0 0 15px #00d4ff9c;
  opacity:.86;
}

.jv-torso {
  position:absolute;left:50%;top:91px;width:54px;height:47px;
  transform:translateX(-50%) translateZ(18px);
  border-radius:24px 24px 27px 27px / 25px 25px 23px 23px;
  background:
    radial-gradient(circle at 30% 18%,#ffffff 0 9%,transparent 10%),
    radial-gradient(circle at 70% 78%,#a5b1c0 0 9%,transparent 24%),
    linear-gradient(145deg,#ffffff 0%,#eef5ff 38%,#cdd8e5 72%,#9ca8b8 100%);
  border:1px solid #ffffffc7;
  box-shadow:
    inset 8px 7px 14px #ffffffd9,
    inset -12px -12px 18px #7b879633,
    0 12px 22px #0007,
    0 0 15px #00d4ff22;
  z-index:3;
}
.jv-torso::before {
  content:'';position:absolute;left:50%;top:-10px;width:26px;height:17px;
  transform:translateX(-50%);border-radius:50%;
  background:linear-gradient(180deg,#eef5ff,#b7c3d0);
  box-shadow:inset 0 4px 8px #fff9,inset 0 -4px 8px #7b879644;
}
.jv-core {
  position:absolute;left:50%;top:111px;width:15px;height:15px;
  transform:translateX(-50%);border-radius:50%;
  background:radial-gradient(circle,#ffffff 0 12%,#72f4ff 38%,#00a8cf 70%,#005d7b 100%);
  box-shadow:0 0 9px #00d4ff,0 0 22px #00d4ff99;
  animation:jv-core-pulse 2.1s ease-in-out infinite;
  z-index:4;
}

.jv-arm {
  position:absolute;top:96px;width:24px;height:40px;border-radius:16px;
  background:
    radial-gradient(circle at 32% 18%,#fff 0 11%,transparent 12%),
    linear-gradient(145deg,#ffffff,#e4ebf5 42%,#aeb9c7 100%);
  border:1px solid #ffffffb8;
  box-shadow:
    inset 5px 5px 9px #ffffffcc,
    inset -7px -8px 12px #7f8b9944,
    0 10px 18px #0007,
    0 0 11px #00d4ff26;
  z-index:2;
}
.jv-arm::before {
  content:'';position:absolute;left:50%;top:-8px;width:9px;height:9px;
  transform:translateX(-50%);border-radius:50%;
  background:#cbd7e5;box-shadow:inset 2px 2px 4px #fff,inset -2px -2px 5px #7f8b9966;
}
.jv-arm::after {
  content:'';position:absolute;left:50%;bottom:-6px;width:13px;height:13px;
  transform:translateX(-50%);border-radius:50%;
  background:linear-gradient(145deg,#fff,#c5d0de);
  box-shadow:inset 2px 2px 4px #fff,inset -3px -3px 5px #7f8b9955,0 5px 9px #0005;
}
.jv-arm-l { left:11px; animation:jv-arm-idle-l 3.4s ease-in-out infinite; }
.jv-arm-r { right:11px; animation:jv-arm-idle-r 3.4s ease-in-out infinite; }

.jv-btn[data-st="listening"]::before {
  background:radial-gradient(ellipse at center,#10b9813d 0%,#10b98118 38%,transparent 72%);
  animation:jv-halo-pulse 1s ease-in-out infinite;
}
.jv-btn[data-st="listening"] .jv-arm-l { animation:jv-arm-listen-l .62s ease-in-out infinite; }
.jv-btn[data-st="listening"] .jv-arm-r { animation:jv-arm-listen-r .62s ease-in-out infinite; }
.jv-btn[data-st="listening"] .jv-ring {
  display:block;position:absolute;left:50%;top:45%;width:80px;height:80px;
  transform:translate(-50%,-50%);border:1px solid #10b981cc;border-radius:50%;
  box-shadow:0 0 18px #10b98188;animation:jv-ring 1.15s ease-out infinite;
}
.jv-btn[data-st="listening"] .jv-eye {
  background:#b8fff8;
  box-shadow:0 0 10px #10b981,0 0 24px #10b981cc,0 0 36px #10b98188;
}
.jv-btn[data-st="speaking"] .jv-eye { animation:jv-eye-speak .32s ease-in-out infinite; }
.jv-btn[data-st="speaking"] .jv-mouth { animation:jv-smile-speak .32s ease-in-out infinite; }
.jv-btn[data-st="speaking"] .jv-core {
  background:radial-gradient(circle,#ffffff 0 12%,#c4b5fd 38%,#8b5cf6 70%,#4c1d95 100%);
  box-shadow:0 0 10px #8b5cf6,0 0 24px #8b5cf699;
}
.jv-btn[data-st="thinking"] .jv-face::after,
.jv-btn.warn .jv-face::after { animation:jv-thinking-scan 1s ease-in-out infinite; }
.jv-btn[data-st="thinking"]::before,
.jv-btn.warn::before {
  background:radial-gradient(ellipse at center,#f59e0b38 0%,#f59e0b16 38%,transparent 72%);
}
.jv-btn[data-st="thinking"] .jv-core,
.jv-btn.warn .jv-core {
  background:radial-gradient(circle,#ffffff 0 12%,#fde68a 38%,#f59e0b 70%,#7c4300 100%);
  box-shadow:0 0 10px #f59e0b,0 0 24px #f59e0b99;
}
.jv-btn[data-st="happy"]::before {
  background:radial-gradient(ellipse at center,#10b98142 0%,#10b98118 40%,transparent 72%);
}
.jv-btn[data-st="happy"] .jv-mouth {
  width:32px;height:13px;border-color:#8fffe9;box-shadow:0 0 9px #10b981,0 0 18px #10b981aa;
}
.jv-btn[data-st="happy"] .jv-core {
  background:radial-gradient(circle,#ffffff 0 12%,#a7f3d0 38%,#10b981 70%,#065f46 100%);
  box-shadow:0 0 10px #10b981,0 0 24px #10b98199;
}
.jv-btn[data-st="alert"]::before {
  background:radial-gradient(ellipse at center,#ef444440 0%,#ef444414 40%,transparent 72%);
}
.jv-btn[data-st="alert"] .jv-core {
  background:radial-gradient(circle,#ffffff 0 12%,#fecaca 38%,#ef4444 70%,#7f1d1d 100%);
  box-shadow:0 0 12px #ef4444,0 0 28px #ef444499;
}

.jv-assistant-bubble {
  max-width:270px;border:1px solid #00d4ff45;border-radius:16px 16px 5px 16px;
  background:rgba(8,18,34,.96);color:#e2f8ff;padding:11px 13px;
  font-size:12px;line-height:1.45;box-shadow:0 10px 34px #0009,0 0 20px #00d4ff22;
  backdrop-filter:blur(14px);animation:jv-toast .22s ease;pointer-events:all;
  white-space:pre-wrap;
}
.jv-assistant-bubble.user { border-color:#8b5cf666;color:#f3edff; }
.jv-assistant-bubble.happy { border-color:#10b98177;color:#ddfff3;box-shadow:0 10px 34px #0009,0 0 20px #10b98133; }
.jv-assistant-bubble.alert { border-color:#ef444477;color:#ffe8e8;box-shadow:0 10px 34px #0009,0 0 20px #ef444433; }
.jv-assistant-bubble.listening { border-color:#10b98177;color:#d8fff2;animation:jv-blink 1.1s ease-in-out infinite; }

/* ── Toast ── */
.jv-toasts { display:flex; flex-direction:column; gap:7px; align-items:flex-end; }
.jv-toast {
  background:rgba(10,22,40,.97); border:1px solid #00d4ff44;
  border-radius:12px; padding:10px 13px 10px 12px;
  max-width:256px; backdrop-filter:blur(12px);
  box-shadow:0 4px 22px #0007; animation:jv-toast .25s ease; position:relative;
}
.jv-toast.wellness { border-color:#10b98155; }
.jv-toast.warn     { border-color:#f59e0b55; }
.jv-t-title { color:#00d4ff; font-size:11px; font-weight:600; margin-bottom:3px; }
.jv-t-title.wellness { color:#10b981; }
.jv-t-title.warn     { color:#f59e0b; }
.jv-t-msg   { color:#94a3b8; font-size:10px; line-height:1.45; padding-right:16px; }
.jv-t-close {
  position:absolute; top:6px; right:8px;
  background:none; border:none; color:#475569; cursor:pointer; font-size:13px;
}

/* ── Panel ── */
.jv-panel {
  width:290px; background:rgba(9,19,36,.98);
  border:1px solid #00d4ff33; border-radius:16px;
  backdrop-filter:blur(16px); box-shadow:0 10px 40px #000a;
  overflow:hidden; animation:jv-in .22s ease;
}
.jv-ph {
  padding:11px 14px; border-bottom:1px solid #00d4ff15;
  display:flex; align-items:center; justify-content:space-between;
  background:linear-gradient(135deg,#00d4ff0a,transparent);
}
.jv-ph-left   { display:flex; align-items:center; gap:8px; }
.jv-ph-title  { color:#00d4ff; font-size:14px; font-weight:700; letter-spacing:.5px; }
.jv-ph-dot    { width:7px; height:7px; border-radius:50%; background:#10b981;
  box-shadow:0 0 6px #10b981; animation:jv-blink 2s ease-in-out infinite; }
.jv-ph-right  { display:flex; align-items:center; gap:10px; }
.jv-ph-status { font-size:9px; display:flex; align-items:center; gap:4px; }
.jv-ph-close  { background:none; border:none; color:#475569; cursor:pointer; font-size:17px; }

.jv-status-bar {
  padding:5px 14px; font-size:10px;
  display:flex; align-items:center; justify-content:space-between;
  border-bottom:1px solid #00d4ff0d; color:#64748b;
}

.jv-warn-bar  {
  padding:7px 14px; background:#f59e0b12;
  border-bottom:1px solid #f59e0b28; color:#f59e0b; font-size:10px;
  display:flex; align-items:center; gap:6px;
}

.jv-reply-zone {
  padding:10px 14px; color:#e2e8f0; font-size:11px; line-height:1.55;
  max-height:90px; overflow-y:auto; border-bottom:1px solid #00d4ff0d;
  display:none;
}
.jv-reply-zone.thinking { color:#64748b; }

.jv-quick { padding:8px 10px; display:flex; flex-wrap:wrap; gap:5px; }
.jv-qbtn {
  background:#00d4ff0c; border:1px solid #00d4ff28; color:#00d4ffcc;
  border-radius:14px; padding:4px 11px; cursor:pointer;
  font-size:10px; font-family:inherit; transition:all .15s;
}
.jv-qbtn:hover { background:#00d4ff22; color:#00d4ff; border-color:#00d4ff55; }

.jv-row {
  padding:8px 12px; border-top:1px solid #00d4ff0f;
  display:flex; gap:6px;
}
.jv-input {
  flex:1; background:#ffffff08; border:1px solid #00d4ff20;
  border-radius:9px; padding:7px 11px; color:#e2e8f0;
  font-size:11px; outline:none; font-family:inherit; transition:border .15s;
}
.jv-input:focus { border-color:#00d4ff55; }
.jv-send {
  background:#00d4ff18; border:1px solid #00d4ff44; color:#00d4ff;
  border-radius:9px; padding:0 14px; cursor:pointer; font-size:14px;
  transition:background .15s;
}
.jv-send:hover    { background:#00d4ff33; }
.jv-send:disabled { opacity:.35; cursor:not-allowed; }

/* ── Mic button ── */
.jv-mic {
  background:#00d4ff0e;border:1px solid #00d4ff33;color:#00d4ffcc;
  border-radius:9px;padding:0 11px;cursor:pointer;font-size:15px;
  transition:all .15s;flex-shrink:0;
}
.jv-mic:hover  { background:#00d4ff22;border-color:#00d4ff66; }
.jv-mic.active { background:#10b98122;border-color:#10b981;color:#10b981;
  animation:jv-blink .9s ease-in-out infinite; }
`

// ─── Inject ───────────────────────────────────────────────────────────────────
function injectCSS(): void {
  document.querySelectorAll('style[id^="jv-css"]').forEach((el) => el.remove())
  const s = document.createElement('style')
  s.id = 'jv-css-v3'
  s.textContent = CSS
  document.head.appendChild(s)
}

function createRoot(): HTMLElement {
  const root = document.createElement('div')
  root.id = 'ai-personal-assistant-root'
  document.body.appendChild(root)
  const wrap = document.createElement('div')
  wrap.className = 'jv'
  root.appendChild(wrap)
  return wrap
}

// ─── Toast system ─────────────────────────────────────────────────────────────
let toastBox: HTMLElement
function getToastBox(wrap: HTMLElement): HTMLElement {
  if (!toastBox || !toastBox.isConnected) {
    toastBox = document.createElement('div')
    toastBox.className = 'jv-toasts'
    wrap.prepend(toastBox)
  }
  return toastBox
}

function toast(
  wrap: HTMLElement,
  title: string,
  msg: string,
  kind: 'info' | 'wellness' | 'warn' = 'info',
  ttl = 8000
): void {
  const box = getToastBox(wrap)
  const el = document.createElement('div')
  el.className = `jv-toast ${kind}`
  el.innerHTML = `
    <div class="jv-t-title ${kind}">${title}</div>
    <div class="jv-t-msg">${msg}</div>
    <button class="jv-t-close">✕</button>
  `
  el.querySelector<HTMLButtonElement>('.jv-t-close')!.onclick = () => dismiss(el)
  box.appendChild(el)
  notifCount++
  refreshBadge()
  setTimeout(() => dismiss(el), ttl)
}

function dismiss(el: HTMLElement): void {
  el.style.opacity = '0'
  el.style.transition = 'opacity .3s'
  setTimeout(() => { el.remove(); notifCount = Math.max(0, notifCount - 1); refreshBadge() }, 300)
}

function refreshBadge(): void {
  if (!badgeEl) return
  badgeEl.textContent = String(notifCount)
  badgeEl.style.display = notifCount > 0 ? 'flex' : 'none'
}

// ─── 3D Robot Avatar HTML ────────────────────────────────────────────────────
function personHTML(): string {
  return `<div class="jv-person" aria-hidden="true">
    <div class="jv-head">
      <div class="jv-face">
        <div class="jv-eye jv-eye-l"></div>
        <div class="jv-eye jv-eye-r"></div>
        <div class="jv-mouth"></div>
      </div>
    </div>
    <div class="jv-arm jv-arm-l"></div>
    <div class="jv-arm jv-arm-r"></div>
    <div class="jv-torso"></div>
    <div class="jv-core"></div>
  </div>`
}

// ─── Main button ──────────────────────────────────────────────────────────────
let clockEl: HTMLElement
function buildButton(wrap: HTMLElement): void {
  mainBtn = document.createElement('div')
  mainBtn.className = 'jv-btn'
  mainBtn.title = 'AI Personal Assistant voice'

  const ring = document.createElement('div')
  ring.className = 'jv-ring'
  mainBtn.appendChild(ring)

  mainBtn.insertAdjacentHTML('beforeend', personHTML())

  badgeEl = document.createElement('div')
  badgeEl.className = 'jv-badge'
  badgeEl.style.display = 'none'
  mainBtn.appendChild(badgeEl)

  mainBtn.addEventListener('click', () => {
    if (!proactiveAssistantEnabled) {
      requestMicPermissionAndStart()
      return
    }
    togglePanel(wrap)
  })

  // Clock label
  clockEl = document.createElement('div')
  clockEl.className = 'jv-clock'
  clockEl.textContent = getTime()

  const btnWrap = document.createElement('div')
  btnWrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:3px;'
  btnWrap.appendChild(mainBtn)
  btnWrap.appendChild(clockEl)

  wrap.appendChild(btnWrap)

  // Tick every second
  setInterval(() => { clockEl.textContent = getTime() }, 1000)
}

function getTime(): string {
  return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })
}

function requestMicPermissionAndStart(): void {
  if (!voiceEnabled) {
    showAssistantBubble('Voice is disabled in assistant settings.', 'alert')
    return
  }
  const permissionRequest = navigator.mediaDevices?.getUserMedia
    ? navigator.mediaDevices.getUserMedia({ audio: true })
    : Promise.resolve(null)
  permissionRequest
    .then((stream) => {
      stream?.getTracks().forEach((track) => track.stop())
      startProactiveAssistant()
    })
    .catch(() => showAssistantBubble('Microphone permission is needed for voice-first mode.', 'alert'))
}

async function triggerAssistantAutomation(): Promise<void> {
  if (!voiceEnabled || proactiveAssistantEnabled || !navigator.mediaDevices?.getUserMedia) return

  try {
    const status = await navigator.permissions?.query?.({ name: 'microphone' as PermissionName })
    if (status?.state === 'granted') {
      window.setTimeout(() => startProactiveAssistant({ silent: true }), 900)
      return
    }

    if (status?.state === 'prompt') {
      window.setTimeout(() => {
        if (!proactiveAssistantEnabled) {
          showAssistantBubble('Voice automation is ready. Click the avatar once to allow microphone access.', 'info')
        }
      }, 1600)
    }
  } catch {
    window.setTimeout(() => {
      if (!proactiveAssistantEnabled) {
        showAssistantBubble('Voice automation is ready. The browser needs one click for microphone permission.', 'info')
      }
    }, 1600)
  }
}

function setAssistantState(state: AssistantVisualState): void {
  setBtn(state)
}

function setBtn(state: AssistantVisualState): void {
  const colors: Record<AssistantVisualState, string> = {
    idle:'#00d4ff',
    listening:'#10b981',
    thinking:'#f59e0b',
    speaking:'#8b5cf6',
    happy:'#10b981',
    alert:'#ef4444',
    warn:'#f59e0b',
  }
  const color = colors[state]

  mainBtn.dataset.st = state
  mainBtn.style.borderColor = 'transparent'
  mainBtn.style.boxShadow = 'none'
  mainBtn.classList.toggle('warn', state === 'warn' || state === 'alert')

  mainBtn.querySelectorAll<HTMLElement>('.jv-eye').forEach(el => {
    el.style.boxShadow = '0 0 7px #00d4ff,0 0 16px #00d4ffcc,0 0 28px #00d4ff88'
  })
  const mouth = mainBtn.querySelector<HTMLElement>('.jv-mouth')
  if (mouth) mouth.style.boxShadow = `0 0 6px ${color}66`
  const core = mainBtn.querySelector<HTMLElement>('.jv-core')
  if (core) {
    core.style.background = `radial-gradient(circle,#ffffff 0 10%,${color} 42%,${color}88 100%)`
    core.style.boxShadow = `0 0 10px ${color},0 0 22px ${color}99`
  }

  if (clockEl) clockEl.style.color = color + 'aa'
}

function decideAssistantGesture(context: AssistantGestureContext): AssistantGesture {
  const text = `${context.userText ?? ''} ${context.assistantReply ?? ''}`.toLowerCase()
  const intent = context.intent ?? detectAssistantIntent(text)

  if (context.emotion === 'happy') return 'happy'
  if (context.emotion === 'alert') return 'alert'
  if (gestureConfig[intent]) return gestureConfig[intent]
  if (matchesIntent(text, 'greeting')) return 'wave'
  if (matchesIntent(text, 'positive')) return 'nod'
  if (matchesIntent(text, 'negative')) return 'shake'
  if (matchesIntent(text, 'question') || matchesIntent(text, 'thinking')) return 'think'
  if (matchesIntent(text, 'success')) return 'happy'
  if (matchesIntent(text, 'warning') || matchesIntent(text, 'reminder')) return 'alert'
  if (matchesIntent(text, 'explaining')) return 'explain'
  if (matchesIntent(text, 'goodbye')) return 'wave'

  return 'idle'
}

function playDynamicAssistantGesture(context: AssistantGestureContext): AssistantGesture {
  const gesture = decideAssistantGesture(context)
  playAssistantGesture(gesture)
  return gesture
}

function playAssistantGesture(gesture: AssistantGesture): void {
  if (!mainBtn) return
  if (assistantGestureTimer) {
    window.clearTimeout(assistantGestureTimer)
    assistantGestureTimer = null
  }
  mainBtn.dataset.gesture = gesture
  const duration = gestureTiming[gesture]
  if (duration > 0) {
    assistantGestureTimer = window.setTimeout(() => {
      if (mainBtn.dataset.gesture === gesture) mainBtn.dataset.gesture = 'idle'
    }, duration)
  }
}

function detectAssistantIntent(text: string): AssistantIntent {
  if (matchesIntent(text, 'greeting')) return 'greeting'
  if (matchesIntent(text, 'goodbye')) return 'goodbye'
  if (matchesIntent(text, 'warning')) return 'warning'
  if (matchesIntent(text, 'reminder')) return 'reminder'
  if (matchesIntent(text, 'negative')) return 'negative'
  if (matchesIntent(text, 'positive')) return 'positive'
  if (matchesIntent(text, 'question')) return 'question'
  if (matchesIntent(text, 'thinking')) return 'thinking'
  if (matchesIntent(text, 'success')) return 'success'
  if (matchesIntent(text, 'explaining')) return 'explaining'
  return 'unknown'
}

function matchesIntent(text: string, intent: AssistantIntent | 'explanation'): boolean {
  const patterns: Record<string, RegExp[]> = {
    greeting: [
      /\b(hello|hi|hey|good\s*(morning|afternoon|evening)|namaste|namaskar|kaise ho|kaise hain)\b/,
      /\b(good to see you|welcome back|milkar khushi)\b/,
    ],
    positive: [
      /\b(yes|yeah|yep|sure|okay|ok|haan|han|haa|bilkul|theek|achha|badhiya|fine|good|great|done|kiya|kar liya)\b/,
      /\b(i am good|feeling good|all good|sab theek)\b/,
    ],
    negative: [
      /\b(no|nope|not yet|nahi|nahin|abhi nahi|mat|never|bad|tired|sleepy|thaka|thak gaya|problem|issue)\b/,
      /\b(not feeling|not good|not fine|mood off)\b/,
    ],
    question: [
      /\?$/,
      /\b(what|why|how|when|where|who|which|can you|could you|kya|kaise|kab|kahan|kyun|batao)\b/,
    ],
    reminder: [
      /\b(remind|reminder|remember|yaad|paani|water|meal|lunch|dinner|break|medicine|hydrated)\b/,
      /\b(have you had|do not skip|please drink|take a short break)\b/,
    ],
    warning: [
      /\b(warning|alert|careful|urgent|health|tired|sleep|rest|break|hydration|skip|slow today)\b/,
      /\b(take it slow|do not skip|please drink|active for a while)\b/,
    ],
    explaining: [
      /\b(because|means|that means|for example|first|second|third|step|steps|explain|samjho|matlab|reason)\b/,
      /\b(i can help|you can|here is|here are|process|flow)\b/,
    ],
    thinking: [
      /\b(thinking|maybe|perhaps|not sure|let me check|checking|analyze|analyse|soch|shayad)\b/,
    ],
    success: [
      /\b(success|completed|great|excellent|awesome|nice|done|happy|productive|good job|well done|badhiya)\b/,
    ],
    goodbye: [
      /\b(bye|goodbye|see you|later|alvida|phir milenge|good night)\b/,
    ],
  }
  const list = patterns[intent] ?? []
  return list.some((pattern) => pattern.test(text))
}

function createAssistantMetadata(userText: string, reply: string, preferred?: Partial<AssistantResponseMeta>): AssistantResponseMeta {
  const resolvedReply = resolveAssistantTemplate(reply)
  const intent = preferred?.intent ?? detectAssistantIntent(`${userText} ${reply}`.toLowerCase())
  const emotion = preferred?.emotion ?? (intent === 'negative' || intent === 'warning' || intent === 'reminder' ? 'alert' : intent === 'positive' || intent === 'success' || intent === 'greeting' ? 'happy' : 'neutral')
  const gesture = preferred?.gesture ?? decideAssistantGesture({ userText, assistantReply: resolvedReply, intent, emotion })
  return {
    reply: resolvedReply,
    emotion,
    gesture,
    state: preferred?.state ?? 'speaking',
    intent,
  }
}

function parseAssistantMetadataResponse(rawReply: string, userText: string): AssistantResponseMeta {
  const trimmed = rawReply.trim()
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<AssistantResponseMeta> & { reply?: string }
      if (parsed.reply) return createAssistantMetadata(userText, parsed.reply, parsed)
    } catch {}
  }
  return createAssistantMetadata(userText, rawReply)
}

async function loadAssistantConversationBank(): Promise<AssistantConversationBank | null> {
  if (assistantConversationBank) return assistantConversationBank
  if (assistantConversationBankPromise) return assistantConversationBankPromise

  assistantConversationBankPromise = (async () => {
    const paths = ['assistant-conversations.json', 'dist/assistant-conversations.json']
    for (const path of paths) {
      try {
        const res = await fetch(chrome.runtime.getURL(path))
        if (!res.ok) continue
        const bank = await res.json() as AssistantConversationBank
        if (Array.isArray(bank.rules)) {
          assistantConversationBank = bank
          return bank
        }
      } catch {}
    }
    return null
  })()

  return assistantConversationBankPromise
}

async function findJsonConversationReply(userText: string): Promise<AssistantResponseMeta | null> {
  const bank = await loadAssistantConversationBank()
  if (!bank) return null

  const normalized = normalizeAssistantAnswer(userText)
  const scored = bank.rules
    .map((rule) => ({ rule, score: scoreConversationRule(rule, normalized) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)

  const best = scored[0]?.rule
  if (!best) return null

  const reply = pickRandom(best.replies)
  return {
    reply: resolveAssistantTemplate(reply),
    emotion: best.emotion,
    gesture: best.gesture,
    state: best.state,
    intent: best.intent,
    source: 'json',
  }
}

function scoreConversationRule(rule: AssistantConversationRule, normalizedText: string): number {
  let score = 0
  const keywords = rule.keywords ?? []
  const phrases = rule.phrases ?? []

  for (const phrase of phrases) {
    const normalizedPhrase = normalizeAssistantAnswer(phrase)
    if (normalizedPhrase && normalizedText.includes(normalizedPhrase)) score += 12
  }

  for (const keyword of keywords) {
    const normalizedKeyword = normalizeAssistantAnswer(keyword)
    if (!normalizedKeyword) continue
    if (normalizedText === normalizedKeyword) score += 10
    else if (normalizedText.includes(normalizedKeyword)) score += normalizedKeyword.includes(' ') ? 8 : 4
  }

  const detectedIntent = detectAssistantIntent(normalizedText)
  if (detectedIntent === rule.intent) score += 3
  return score
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

function resolveAssistantTemplate(text: string): string {
  return text.replace(/\{userName\}/g, getAssistantUserName())
}

function getAssistantUserName(): string {
  return userName?.trim() || 'there'
}

function getAssistantStoredNumber(key: string): Promise<number | null> {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get(key, (result) => {
        const value = result?.[key]
        resolve(typeof value === 'number' ? value : null)
      })
    } catch {
      resolve(null)
    }
  })
}

function setAssistantStoredNumber(key: string, value: number): Promise<void> {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.set({ [key]: value }, () => resolve())
    } catch {
      resolve()
    }
  })
}

function showAssistantBubble(text: string, type: AssistantBubbleType = 'info'): void {
  if (!wrapEl) return
  if (!assistantBubbleEl || !assistantBubbleEl.isConnected) {
    assistantBubbleEl = document.createElement('div')
    wrapEl.prepend(assistantBubbleEl)
  }
  assistantBubbleEl.className = `jv-assistant-bubble ${type}`
  assistantBubbleEl.textContent = text
  assistantBubbleEl.style.display = 'block'
  if (assistantBubbleTimer) window.clearTimeout(assistantBubbleTimer)
  assistantBubbleTimer = window.setTimeout(() => {
    if (assistantBubbleEl) assistantBubbleEl.style.display = 'none'
  }, type === 'listening' ? 15000 : 5000)
}

function showAssistantDebug(userText: string, meta: AssistantResponseMeta): string {
  const source = meta.source ?? 'unknown'
  const agent = meta.agentUsed ? `/${meta.agentUsed}` : ''
  console.info('[AI Personal Assistant Voice]', {
    heard: userText,
    reply: meta.reply,
    source,
    agentUsed: meta.agentUsed,
    intent: meta.intent,
    emotion: meta.emotion,
    gesture: meta.gesture,
    error: meta.error,
  })
  return `You said: ${userText}\nReply (${source}${agent}): ${meta.reply}`
}

function speakAssistant(text: string, context: AssistantGestureContext = {}): Promise<void> {
  return new Promise((resolve) => {
    stopVoiceListening()
    assistantIsSpeaking = true
    setAssistantState('speaking')
    playDynamicAssistantGesture({
      ...context,
      assistantReply: context.assistantReply ?? text,
      intent: context.intent ?? detectAssistantIntent(`${context.userText ?? ''} ${text}`.toLowerCase()),
    })
    showAssistantBubble(context.bubbleText ?? text, context.bubbleType ?? 'info')

    const finish = () => {
      assistantIsSpeaking = false
      resolve()
      if (assistantWaitingForAnswer && proactiveAssistantEnabled) {
        window.setTimeout(() => startVoiceListening(), 1500)
      } else {
        playAssistantGesture('idle')
        setAssistantState('idle')
      }
    }

    if (!voiceEnabled) {
      window.setTimeout(finish, 700)
      return
    }

    const safeText = text.slice(0, 300)
    const speechLang = getSpeechLanguage(text)
    const speechRate = getSpeechRate(speechLang)
    const speechPitch = getSpeechPitch(speechLang)
    let done = false
    const complete = () => { if (done) return; done = true; finish() }

    // Route TTS through background service worker (chrome.tts unavailable in content scripts)
    speakViaBackground(
      safeText, speechLang, speechRate, speechPitch, voiceName,
      complete,
      () => speakWithWebSpeech(safeText, speechLang, speechRate, speechPitch, complete),
    )
  })
}

function startVoiceListening(): void {
  if (!proactiveAssistantEnabled || assistantIsSpeaking || assistantIsListening) return

  const SpeechRecog = ((window as unknown as Record<string, unknown>).SpeechRecognition
    || (window as unknown as Record<string, unknown>).webkitSpeechRecognition) as (new () => SpeechRecognition) | undefined

  if (!SpeechRecog) {
    setAssistantState('alert')
    showAssistantBubble('Voice recognition is not supported in this browser.', 'alert')
    return
  }

  try { proactiveRecognition?.stop() } catch {}
  proactiveRecognition = new SpeechRecog()
  proactiveRecognition.lang = getRecognitionLanguage()
  proactiveRecognition.continuous = false
  proactiveRecognition.interimResults = true
  proactiveRecognition.maxAlternatives = 1
  assistantIsListening = true
  setAssistantState('listening')
  playAssistantGesture('listen')
  showAssistantBubble('Listening...', 'listening')

  proactiveRecognition.onresult = (event: SpeechRecognitionEvent) => {
    const result = event.results[event.results.length - 1]
    if (!result.isFinal) return
    const transcript = result[0].transcript.trim()
    if (transcript) {
      assistantIsListening = false
      assistantWaitingForAnswer = false
      assistantHandlingVoiceResult = true
      stopVoiceListening()
      handleVoiceResult(transcript)
    }
  }

  proactiveRecognition.onerror = () => {
    assistantIsListening = false
    setAssistantState('alert')
    if (assistantWaitingForAnswer) showAssistantBubble('I could not hear that clearly. Please try again.', 'alert')
    if (proactiveAssistantEnabled && !assistantIsSpeaking && !assistantHandlingVoiceResult) {
      window.setTimeout(() => startVoiceListening(), 1200)
    }
  }

  proactiveRecognition.onend = () => {
    assistantIsListening = false
    if (proactiveAssistantEnabled && !assistantIsSpeaking && !assistantHandlingVoiceResult) {
      window.setTimeout(() => startVoiceListening(), 900)
    }
  }

  try { proactiveRecognition.start() } catch {
    assistantIsListening = false
  }
}

function stopVoiceListening(): void {
  assistantIsListening = false
  try { proactiveRecognition?.stop() } catch {}
  proactiveRecognition = null
  if (!assistantIsSpeaking && !assistantWaitingForAnswer) playAssistantGesture('idle')
}

async function handleVoiceResult(text: string): Promise<void> {
  try {
    if (!text.trim()) return
    setAssistantState('thinking')
    playDynamicAssistantGesture({ userText: text, intent: 'thinking', emotion: 'thinking' })
    showAssistantBubble(text, 'user')

    assistantWaitingForAnswer = false

    const metadata = await getDynamicAssistantResponse(text)
    const state: AssistantVisualState = metadata.emotion === 'alert' ? 'alert' : metadata.emotion === 'happy' ? 'happy' : 'speaking'
    const bubbleType: AssistantBubbleType = metadata.emotion === 'alert' ? 'alert' : metadata.emotion === 'happy' ? 'happy' : 'info'

    setAssistantState(state)
    playDynamicAssistantGesture({
      userText: text,
      assistantReply: metadata.reply,
      intent: metadata.intent,
      emotion: metadata.emotion,
    })
    const debugText = showAssistantDebug(text, metadata)
    await speakAssistant(metadata.reply, {
      userText: text,
      assistantReply: metadata.reply,
      intent: metadata.intent,
      emotion: metadata.emotion,
      bubbleText: debugText,
      bubbleType,
    })
  } finally {
    assistantHandlingVoiceResult = false
    if (proactiveAssistantEnabled) {
      // 1800ms gap after assistant finishes speaking — prevents mic from picking up TTS echo/reverb
      window.setTimeout(() => startVoiceListening(), 1800)
    }
  }
}

async function getDynamicAssistantResponse(userText: string): Promise<AssistantResponseMeta> {
  // Tier 1: Local JSON keyword match — instant (0ms)
  const jsonReply = await findJsonConversationReply(userText)
  if (jsonReply) return jsonReply

  // Tier 2: Python fast server — JSON match server-side + LRU cache + Ollama AI (~0-3s)
  const fastReply = await callFastServer(userText)
  if (fastReply) return fastReply

  // Tier 3: Background worker AI (fallback when Python server is down)
  const aiReply = await getAiAssistantResponse(userText)
  if (aiReply) return { ...aiReply, source: aiReply.source ?? 'ai' }

  // Tier 4: Static local fallback
  const fallbackReply = createLocalDynamicReply(userText)
  return { ...createAssistantMetadata(userText, fallbackReply), source: 'local' }
}

async function getAiAssistantResponse(userText: string): Promise<AssistantResponseMeta | null> {
  const res = await sendMsg<{ success?: boolean; message?: string; error?: string; agentUsed?: string }>('CHAT_MESSAGE', { message: userText })
  if (res.data?.message) {
    return {
      ...parseAssistantMetadataResponse(res.data.message, userText),
      source: 'ai',
      agentUsed: res.data.agentUsed,
      error: res.data.error,
    }
  }
  console.warn('[AI Personal Assistant Voice] AI response missing, using fallback', {
    heard: userText,
    transportSuccess: res.success,
    response: res.data,
    error: res.error,
  })
  return null
}

function shouldUseLiveAssistantProvider(userText: string): boolean {
  const normalized = normalizeAssistantAnswer(userText)
  const livePatterns = [
    /\b(live|current|latest|today|now|right now|real time|update|news|search|check|fetch|show|open)\b/,
    /\b(abhi|aaj|kal|latest|taaza|current|live|dikhao|batao|check karo|search karo)\b/,
    /\b(weather|mausam|temperature|rain|barish|stock|price|score|cricket|email|calendar)\b/,
    /\b(todo|task|reminder|remind|note|focus|pomodoro|summary|activity|productivity)\b/,
    /\b(create|add|save|delete|update|start|stop|schedule|set)\b/,
  ]
  return livePatterns.some((pattern) => pattern.test(normalized))
}

function createLocalDynamicReply(userText: string, error?: string): string {
  const intent = detectAssistantIntent(userText.toLowerCase())
  if (error) return resolveAssistantTemplate('I am having trouble connecting to the AI right now, but I am still listening.')
  if (intent === 'greeting') return resolveAssistantTemplate('Hello {userName}, good to see you. I am listening.')
  if (intent === 'negative' || intent === 'warning') return 'I understand. Take it slow, and tell me what you need right now.'
  if (intent === 'positive' || intent === 'success') return 'Great. I am happy to hear that. What should we focus on next?'
  if (intent === 'question') return 'Good question. Tell me a little more and I will help.'
  if (intent === 'reminder') return 'Sure, I will keep that in mind and remind you at the right time.'
  if (intent === 'goodbye') return resolveAssistantTemplate('Okay {userName}, I will stay quiet for now.')
  return 'I heard you. Tell me more.'
}

async function startProactiveAssistant(options: { silent?: boolean } = {}): Promise<void> {
  if (proactiveAssistantEnabled) return
  proactiveAssistantEnabled = true
  scheduleAssistantReminders()
  scheduleProactiveTalks()
  const shouldSpeakIntro = !options.silent && await shouldSpeakSessionGreeting()

  if (shouldSpeakIntro) {
    assistantWaitingForAnswer = true
    const greeting = createDynamicGreeting()
    await rememberAssistantGreeting()
    speakAssistant(greeting, {
      assistantReply: greeting,
      intent: 'greeting',
      emotion: 'happy',
    })
    return
  }

  assistantWaitingForAnswer = false
  setAssistantState('idle')
  playAssistantGesture('idle')
  showAssistantBubble('Voice automation is active. Speak in English and I will answer in real time.', 'info')
  window.setTimeout(() => startVoiceListening(), 1800)
}

async function shouldSpeakSessionGreeting(): Promise<boolean> {
  const last = await getAssistantStoredNumber(ASSISTANT_GREETING_STORAGE_KEY)
  return !last || Date.now() - last > ASSISTANT_GREETING_GAP_MS
}

function rememberAssistantGreeting(): Promise<void> {
  return setAssistantStoredNumber(ASSISTANT_GREETING_STORAGE_KEY, Date.now())
}

function createDynamicGreeting(): string {
  const hour = new Date().getHours()
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const openers = [
    `${part}, {userName}. I am your AI Personal Assistant. How are you feeling today?`,
    `${part}, {userName}. I am here and ready to assist. What is on your mind?`,
    `${part}, {userName}. How is your energy today? Let me know how I can help.`,
    `${part}, {userName}. I am active and listening. Feel free to ask me anything.`,
  ]
  return resolveAssistantTemplate(openers[Math.floor(Math.random() * openers.length)])
}

// Static fallback pools — used only when AI/Python server is unavailable
const REMINDER_FALLBACK_POOLS: Record<'water' | 'break' | 'lunch' | 'evening', string[]> = {
  water: [
    '{userName}, a quick hydration check. Have you had water in the last hour?',
    'Staying hydrated sharpens your focus. Time for a glass of water, {userName}.',
    '{userName}, your body needs regular hydration. Please take a moment to drink some water.',
    'Water reminder, {userName}. Even mild dehydration reduces concentration and energy.',
    '{userName}, a glass of water right now can improve your focus for the next hour.',
    'Quick check, {userName} — is your water bottle nearby? Please have some water.',
    '{userName}, hydration is one of the simplest ways to maintain performance. Drink up.',
  ],
  break: [
    '{userName}, you have been working steadily. A short break will help you stay sharp.',
    'Regular breaks improve sustained productivity. Step away for five minutes, {userName}.',
    '{userName}, consider a brief stretch and some rest for your eyes. You have earned it.',
    '{userName}, your brain performs better after a short reset. Take two minutes away from the screen.',
    'A quick walk or stretch will refresh your focus, {userName}. Take a short break.',
    '{userName}, the most productive people take deliberate breaks. This is yours.',
    '{userName}, rest is part of the work. A short pause now means better output later.',
  ],
  lunch: [
    '{userName}, it is time for lunch. Proper nutrition keeps your energy consistent throughout the day.',
    'Lunch reminder, {userName}. Please step away and have a proper meal.',
    '{userName}, do not skip lunch. A well-fuelled mind thinks more clearly.',
    '{userName}, eating a balanced meal now will prevent the afternoon energy slump.',
    'Your brain runs on glucose, {userName}. Time to refuel with a proper lunch.',
    '{userName}, taking a full lunch break also helps you return to work with better focus.',
    'Midday check-in, {userName}: have you had your lunch yet today?',
  ],
  evening: [
    '{userName}, the day is winding down. How did things go for you today?',
    'Evening check-in, {userName}: what was your most significant achievement today?',
    '{userName}, take a moment to reflect on what you accomplished today. Progress adds up.',
    '{userName}, as the workday closes, consider writing down your top three wins from today.',
    'Well done on another day, {userName}. What would you like to prioritise tomorrow?',
    '{userName}, how is your energy at the end of the day? Make sure to rest and recover tonight.',
    'Before you wrap up, {userName}: is there anything time-sensitive that still needs attention?',
  ],
}
// Per-topic anti-repeat trackers (declared once outside any function — fixes the bug where they reset every call)
const reminderLastIndexes: Record<string, number[]> = {}

function getStaticReminderFallback(topic: 'water' | 'break' | 'lunch' | 'evening'): string {
  const options = REMINDER_FALLBACK_POOLS[topic]
  if (!reminderLastIndexes[topic]) reminderLastIndexes[topic] = []
  const idx = pickUniqueIndex(options.length, reminderLastIndexes[topic], 3)
  return resolveAssistantTemplate(options[idx])
}

async function getAIReminderMessage(topic: 'water' | 'break' | 'lunch' | 'evening'): Promise<string> {
  // Prefetched AI message is ready → deliver instantly, then start generating next in background
  if (prefetchedReminders[topic]) {
    const msg = prefetchedReminders[topic]!
    delete prefetchedReminders[topic]
    void prefetchNextReminder(topic)
    return msg
  }
  // No prefetch ready — try live AI (1-3s) and start next prefetch for the time after
  const name = getAssistantUserName()
  const h = new Date().getHours()
  const t = `${h % 12 || 12}:${String(new Date().getMinutes()).padStart(2, '0')}${h < 12 ? 'AM' : 'PM'}`
  const map: Record<string, string> = {
    water:   `Write a professional 1-sentence reminder for ${name} to drink water. Time: ${t}. Unique and specific. No quotes.`,
    break:   `Write a professional 1-sentence reminder for ${name} to take a short work break. Time: ${t}. Caring and direct. No quotes.`,
    lunch:   `Write a professional 1-sentence reminder for ${name} to have lunch. Time: ${t}. Warm and concise. No quotes.`,
    evening: `Write a professional 1-sentence evening check-in question for ${name} about their day. Time: ${t}. No quotes.`,
  }
  const ai = await generateDynamicMessage(map[topic])
  void prefetchNextReminder(topic)
  return ai ? ai : getStaticReminderFallback(topic)
}

function scheduleAssistantReminders(): void {
  if (assistantReminderTimers.length) return
  // Prefetch first reminders so they're ready when timers fire
  void prefetchNextReminder('water')
  void prefetchNextReminder('break')
  assistantReminderTimers.push(window.setInterval(async () => {
    const msg = await getAIReminderMessage('water')
    void askAssistantReminder('water', msg, 45 * 60 * 1000)
  }, 45 * 60 * 1000))
  assistantReminderTimers.push(window.setInterval(async () => {
    const msg = await getAIReminderMessage('break')
    void askAssistantReminder('break', msg, 2 * 60 * 60 * 1000)
  }, 2 * 60 * 60 * 1000))
  assistantReminderTimers.push(window.setInterval(async () => {
    const now = new Date()
    if (now.getHours() >= 12 && now.getHours() <= 14) {
      const msg = await getAIReminderMessage('lunch')
      void askAssistantReminder('lunch', msg, 6 * 60 * 60 * 1000)
    }
    if (now.getHours() >= 18 && now.getHours() <= 20) {
      const msg = await getAIReminderMessage('evening')
      void askAssistantReminder('evening', msg, 6 * 60 * 60 * 1000)
    }
  }, 30 * 60 * 1000))
}

async function askAssistantReminder(id: string, question: string, minGapMs: number): Promise<void> {
  if (!proactiveAssistantEnabled || assistantIsSpeaking || assistantIsListening || assistantWaitingForAnswer) return
  const now = Date.now()
  if (assistantLastReminderAt[id] && now - assistantLastReminderAt[id] < minGapMs) return
  const storageKey = `assistantReminder:${id}:lastAskedAt`
  const storedAt = await getAssistantStoredNumber(storageKey)
  if (storedAt && now - storedAt < minGapMs) return
  assistantLastReminderAt[id] = now
  await setAssistantStoredNumber(storageKey, now)
  assistantWaitingForAnswer = true
  speakAssistant(question, {
    assistantReply: question,
    intent: id === 'water' || id === 'break' || id === 'lunch' ? 'reminder' : 'question',
    emotion: id === 'water' || id === 'break' || id === 'lunch' ? 'alert' : 'neutral',
  })
}

function isPositiveReply(text: string): boolean {
  const normalized = normalizeAssistantAnswer(text)
  return [
    'yes', 'yeah', 'ha', 'haa', 'haan', 'han', 'bilkul', 'kiya',
    'kar liya', 'good', 'fine', 'achha', 'theek',
  ].some((word) => normalized.includes(word))
}

function isNegativeReply(text: string): boolean {
  const normalized = normalizeAssistantAnswer(text)
  return [
    'no', 'nahi', 'nahin', 'abhi nahi', 'not yet', 'tired',
    'sleepy', 'bad', 'thaka', 'thak gaya',
  ].some((word) => normalized.includes(word))
}

function normalizeAssistantAnswer(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

// ─── Panel ────────────────────────────────────────────────────────────────────
function togglePanel(wrap: HTMLElement): void {
  isExpanded ? closePanel() : openPanel(wrap)
}

function openPanel(wrap: HTMLElement): void {
  isExpanded = true
  panelEl = buildPanel(wrap)
  wrap.insertBefore(panelEl, wrap.lastElementChild)
}

function closePanel(): void {
  isExpanded = false
  panelEl?.remove()
  panelEl = null
}

function buildPanel(wrap: HTMLElement): HTMLElement {
  const panel = document.createElement('div')
  panel.className = 'jv-panel'

  const actColor = currentIdleState === 'active' ? '#10b981' : '#f59e0b'
  const actLabel = currentIdleState === 'active' ? `Active ${continuousMinutes}m` : currentIdleState === 'idle' ? 'Away' : 'Locked'

  const warnHTML = continuousMinutes >= 120 && currentIdleState === 'active'
    ? `<div class="jv-warn-bar">🚶 ${continuousMinutes}m without a break — go for a walk!</div>`
    : continuousMinutes >= 90 && currentIdleState === 'active'
    ? `<div class="jv-warn-bar">☕ ${continuousMinutes}m active — take a short break!</div>`
    : ''

  panel.innerHTML = `
    <div class="jv-ph">
      <div class="jv-ph-left">
        <div class="jv-ph-dot"></div>
        <span class="jv-ph-title">⚡ AI Personal Assistant</span>
      </div>
      <div class="jv-ph-right">
        <div class="jv-ph-status">
          <div style="width:6px;height:6px;border-radius:50%;background:${actColor};box-shadow:0 0 5px ${actColor};"></div>
          <span style="color:${actColor};">${actLabel}</span>
        </div>
        <button class="jv-ph-close">✕</button>
      </div>
    </div>
    <div class="jv-status-bar">
      <span>${alwaysListenEnabled ? 'Live conversation ready' : 'AI Personal Assistant'}</span>
      <span id="jv-panel-time" style="font-family:monospace;">${getTime()}</span>
    </div>
    ${warnHTML}
    <div class="jv-reply-zone" id="jv-rz"></div>
    <div class="jv-quick">
      <button class="jv-qbtn" data-q="What's the weather in Pune today?">🌤️ Weather</button>
      <button class="jv-qbtn" data-q="Show my pending tasks">✅ Tasks</button>
      <button class="jv-qbtn" data-q="Start 25 minute focus mode">🎯 Focus 25m</button>
      <button class="jv-qbtn" data-q="How productive was I today?">📊 Activity</button>
      <button class="jv-qbtn" data-q="Give me my daily summary">📝 Summary</button>
      <button class="jv-qbtn" data-q="How is my wellness and health?">💚 Wellness</button>
    </div>
    <div class="jv-row">
      <button id="jv-mic" class="jv-mic" title="Start voice-first assistant">🎤</button>
      <div style="flex:1;color:#94a3b8;font-size:11px;display:flex;align-items:center;">Voice-first mode. Speak when the avatar is listening.</div>
    </div>
  `

  // Live clock in panel
  const panelClock = panel.querySelector<HTMLElement>('#jv-panel-time')
  const clockTick = setInterval(() => {
    if (panelClock) panelClock.textContent = getTime()
    else clearInterval(clockTick)
  }, 1000)

  panel.querySelector<HTMLButtonElement>('.jv-ph-close')!.onclick = closePanel

  panel.querySelectorAll<HTMLButtonElement>('.jv-qbtn').forEach((btn) => {
    btn.onclick = () => send(panel, btn.dataset.q ?? '')
  })

  const mic = panel.querySelector<HTMLButtonElement>('#jv-mic')!

  mic.onclick = () => {
    if (proactiveAssistantEnabled) {
      if (assistantIsListening) stopVoiceListening()
      else startVoiceListening()
      return
    }
    requestMicPermissionAndStart()
  }

  if (alwaysListenEnabled) {
    toast(wrap, '🎤 Live Mode', 'Click the mic once to start continuous conversation.', 'info', 4500)
  }

  return panel
}

async function send(panel: HTMLElement, text: string, afterReply?: () => void): Promise<void> {
  if (!text.trim() || isSending) return
  isSending = true

  const inp = panel.querySelector<HTMLInputElement>('#jv-inp')
  const snd = panel.querySelector<HTMLButtonElement>('#jv-snd')
  const rz = panel.querySelector<HTMLElement>('#jv-rz')!

  if (inp) inp.value = ''
  if (snd) {
    snd.disabled = true
    snd.textContent = '…'
  }
  rz.style.display = 'block'
  rz.className = 'jv-reply-zone thinking'
  rz.textContent = 'AI Personal Assistant is thinking...'
  setBtn('thinking')

  const res = await sendMsg<{ success?: boolean; message?: string; error?: string }>('CHAT_MESSAGE', { message: text.trim() })

  if (res.data?.message) {
    const metadata = parseAssistantMetadataResponse(res.data.message, text.trim())
    const reply = metadata.reply.slice(0, 250) + (metadata.reply.length > 250 ? '…' : '')
    rz.className = 'jv-reply-zone'
    rz.textContent = reply
    setAssistantState(metadata.state)
    playDynamicAssistantGesture({
      userText: text.trim(),
      assistantReply: reply,
      intent: metadata.intent,
      emotion: metadata.emotion,
    })
    await speakText(reply)
    playAssistantGesture('idle')
    setAssistantState('idle')
  } else {
    const error = res.data?.error || res.error || 'No response from background service worker'
    rz.className = 'jv-reply-zone'
    rz.textContent = `⚠️ ${error}`
    toast(wrapEl, 'AI Personal Assistant Error', error, 'warn', 7000)
    setBtn('idle')
  }

  if (snd) {
    snd.disabled = false
    snd.textContent = '↑'
  }
  isSending = false
  afterReply?.()
}

function speakText(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (!voiceEnabled) { resolve(); return }
    const safeText = text.slice(0, 260)
    const lang = getSpeechLanguage(text)
    const rate = getSpeechRate(lang)
    const pitch = getSpeechPitch(lang)
    let done = false
    const finish = () => { if (done) return; done = true; resolve() }
    // Route through background (chrome.tts unavailable in content scripts)
    speakViaBackground(
      safeText, lang, rate, pitch, voiceName,
      finish,
      () => speakWithWebSpeech(safeText, lang, rate, pitch, finish),
    )
  })
}

function speakWithWebSpeech(text: string, lang: string, rate: number, pitch: number, onDone: () => void): void {
  if (!window.speechSynthesis) { onDone(); return }
  try {
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = lang
    utterance.rate = rate
    utterance.pitch = pitch
    utterance.volume = 1
    // Use pre-cached voices (avoids empty array on first synchronous call)
    const voices = _cachedVoices.length ? _cachedVoices : window.speechSynthesis.getVoices()
    const preferred = pickVoice(voices, voiceName, lang)
    if (preferred) utterance.voice = preferred
    utterance.onend = onDone
    utterance.onerror = onDone
    window.speechSynthesis.speak(utterance)
  } catch { onDone() }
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
  const scored = voices
    .map((voice) => {
      const name = voice.name.toLowerCase()
      const voiceLang = voice.lang.toLowerCase()
      let score = 0
      const preferredIndex = preferredNames.findIndex((candidate) => name.includes(candidate))
      if (preferredIndex >= 0) score += 120 - preferredIndex * 6
      if (isRoboticVoice(name)) score -= 180
      // Google voices in Chrome are high quality — prefer them on both Hindi and English
      if (name.includes('google') && isHindi) score += 60
      if (name.includes('google') && !isHindi) score += 40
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
    .sort((a, b) => b.score - a.score)

  return scored[0]?.voice
}

function isRoboticVoice(name: string): boolean {
  const normalized = name.toLowerCase()
  return ['espeak', 'flite', 'festival', 'compact', 'default'].some((bad) => normalized.includes(bad))
}

function getRecognitionLanguage(): string {
  return 'en-US'
}

function getSpeechLanguage(text: string): string {
  return 'en-US'
}

function getSpeechRate(lang: string): number {
  if (lang.toLowerCase().startsWith('hi')) return Math.min(0.92, voiceRate || 0.86)
  return voiceRate || 0.86
}

function getSpeechPitch(lang: string): number {
  if (lang.toLowerCase().startsWith('hi')) return Math.max(0.92, voicePitch || 0.92)
  return voicePitch || 0.82
}

function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text)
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

function speakNotification(title: string, message: string): void {
  const cleanTitle = title.replace(/[^\p{L}\p{N}\s:.-]/gu, '').trim()
  speakText(`${cleanTitle}. ${message}`)
}

// ─── Background messages ──────────────────────────────────────────────────────
function listenMessages(wrap: HTMLElement): void {
  chrome.runtime.onMessage.addListener((msg: { type: string; payload?: Record<string, unknown> }) => {
    if (msg.type === 'WELLNESS_ALERT' && msg.payload) {
      const t = String(msg.payload.title ?? ''), m = String(msg.payload.message ?? '')
      const k = t.includes('Walk') || t.includes('Break') ? 'warn' : 'wellness'
      toast(wrap, t, m, k)
    }

    if (msg.type === 'IDLE_STATE_CHANGED' && msg.payload) {
      currentIdleState = String(msg.payload.state ?? 'active')
      continuousMinutes = Math.round(Number(msg.payload.continuousActiveMs ?? 0) / 60000)
      setBtn(continuousMinutes >= 90 && currentIdleState === 'active' ? 'warn' : 'idle')
      if (isExpanded && panelEl) { closePanel(); openPanel(wrap) }
    }

    if (msg.type === 'IDLE_WELCOME_BACK' && msg.payload?.message) {
      toast(wrap, '👋 Welcome back!', String(msg.payload.message), 'wellness', 5000)
      speakText(String(msg.payload.message))
    }

    if (msg.type === 'PROACTIVE_CHECKIN' && msg.payload?.message) {
      const title = String(msg.payload.title ?? 'AI Personal Assistant Check-in')
      const message = String(msg.payload.message)
      toast(wrap, title, message, 'info', 8000)
      if (msg.payload.speak !== false) speakText(message)
    }
  })
}

// ─── Proactive behaviors ──────────────────────────────────────────────────────
async function proactiveGreeting(wrap: HTMLElement): Promise<void> {
  const lastToastAt = await getAssistantStoredNumber(ASSISTANT_PAGE_TOAST_STORAGE_KEY)
  if (lastToastAt && Date.now() - lastToastAt < ASSISTANT_PAGE_TOAST_GAP_MS) return
  await setAssistantStoredNumber(ASSISTANT_PAGE_TOAST_STORAGE_KEY, Date.now())

  const hour = new Date().getHours()
  let greeting = ''

  if (hour >= 5 && hour < 12)      greeting = "🌅 Good morning! AI Personal Assistant is ready."
  else if (hour >= 12 && hour < 17) greeting = "☀️ Good afternoon! AI Personal Assistant is ready to assist."
  else if (hour >= 17 && hour < 21) greeting = "🌆 Good evening! AI Personal Assistant is ready."
  else                               greeting = "🌙 AI Personal Assistant is here — working late tonight?"

  setTimeout(() => toast(wrap, '⚡ AI Personal Assistant Active', greeting, 'info', 5000), 2000)
}

async function refreshIdleStats(): Promise<void> {
  const res = await sendMsg<{ state: string; continuousActiveMinutes: number }>('GET_IDLE_STATS')
  if (res.data) {
    currentIdleState = res.data.state
    continuousMinutes = res.data.continuousActiveMinutes
    setBtn(continuousMinutes >= 90 && currentIdleState === 'active' ? 'warn' : 'idle')
  }
}

// Proactive productivity check at end of day
async function productivityCheck(wrap: HTMLElement): Promise<void> {
  const hour = new Date().getHours()
  if (hour === 17 && new Date().getMinutes() < 5) {
    const res = await sendMsg<{ productivityScore: number }>('GET_ACTIVITY')
    if (res.data) {
      const score = res.data.productivityScore
      const msg = score >= 80
        ? `Outstanding! Your productivity score today is ${score}%. 🎉`
        : score >= 60
        ? `Good work! Productivity: ${score}%. Check the dashboard for insights.`
        : `Productivity today: ${score}%. Tomorrow is a new day! 💪`
      toast(wrap, '📊 End of Day Check', msg, 'info', 8000)
    }
  }
}

// ─── Init ─────────────────────────────────────────────────────────────────────
function init(): void {
  if (
    location.protocol === 'chrome-extension:' ||
    location.protocol === 'chrome:' ||
    document.getElementById('ai-personal-assistant-root')
  ) return

  // Check if extension is enabled before injecting
  sendMsg<{
    name?: string
    extensionEnabled?: boolean
    voiceEnabled?: boolean
    alwaysListenEnabled?: boolean
    voiceLanguage?: string
    voiceName?: string
    voiceRate?: number
    voicePitch?: number
  }>('GET_SETTINGS').then((res) => {
    if (res.data?.extensionEnabled === false) return
    voiceEnabled = res.data?.voiceEnabled !== false
    alwaysListenEnabled = Boolean(res.data?.alwaysListenEnabled)
    voiceLanguage = 'en-US'
    voiceName = res.data?.voiceName || ''
    voiceRate = res.data?.voiceRate || 0.9
    voicePitch = res.data?.voicePitch || 1.0
    userName = res.data?.name || 'User'
    injectAll()
  })
}

function injectAll(): void {
  injectCSS()
  const wrap = createRoot()
  wrapEl = wrap
  buildButton(wrap)
  listenMessages(wrap)

  // Initial data fetch
  refreshIdleStats()

  // Proactive greeting after 2s
  proactiveGreeting(wrap)
  triggerAssistantAutomation()

  // Periodic refresh every minute
  setInterval(() => {
    refreshIdleStats()
    productivityCheck(wrap)
  }, 60_000)

  // Listen for enable/disable toggle from extension
  chrome.runtime.onMessage.addListener((msg: { type: string; payload?: Record<string, unknown> }) => {
    if (msg.type === 'TOGGLE_EXTENSION') {
      const enabled = Boolean(msg.payload?.enabled)
      extensionEnabled = enabled
      const root = document.getElementById('ai-personal-assistant-root')
      if (root) root.style.display = enabled ? '' : 'none'
    }
  })
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init)
} else {
  init()
}
