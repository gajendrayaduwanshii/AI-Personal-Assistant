/**
 * TTS helper — uses chrome.tts (high quality, built-in Chrome voices)
 * with SpeechSynthesis as fallback.
 *
 * chrome.tts advantages over SpeechSynthesis in a Chrome extension:
 *  - Consistent voice quality (Google quality on all platforms)
 *  - Works in all extension contexts (background, sidepanel, content)
 *  - Auto-picks the best voice for the given lang — no manual selection needed
 */

export interface TtsOptions {
  lang?: string
  rate?: number
  pitch?: number
  volume?: number
  voiceName?: string
}

// Voices that are clearly robotic/synthetic — skip them
const ROBOTIC = /espeak|flite|festival|compact|eloquence/i

/** Speak text using chrome.tts → SpeechSynthesis fallback */
export function speak(text: string, opts: TtsOptions = {}, onDone?: () => void): void {
  const safeText = text.slice(0, 400).trim()
  if (!safeText) { onDone?.(); return }

  const lang = opts.lang || 'en-IN'
  const rate = clamp(opts.rate ?? 0.9, 0.6, 1.3)
  const pitch = clamp(opts.pitch ?? 1.0, 0.8, 1.3)

  // ── Try chrome.tts first ──────────────────────────────────────────────────
  if (typeof chrome !== 'undefined' && chrome.tts) {
    chrome.tts.stop()

    const ttsOpts: chrome.tts.SpeakOptions = {
      lang,
      rate,
      pitch,
      volume: opts.volume ?? 1.0,
      onEvent: (event) => {
        if (event.type === 'end' || event.type === 'error') {
          onDone?.()
        }
      },
    }

    // If user explicitly picked a voice, try it
    if (opts.voiceName) ttsOpts.voiceName = opts.voiceName

    chrome.tts.speak(safeText, ttsOpts, () => {
      // chrome.runtime.lastError means TTS failed — fall to SpeechSynthesis
      if (chrome.runtime.lastError) {
        speakWebSpeech(safeText, lang, rate, pitch, opts.voiceName, onDone)
      }
    })
    return
  }

  // ── SpeechSynthesis fallback ──────────────────────────────────────────────
  speakWebSpeech(safeText, lang, rate, pitch, opts.voiceName, onDone)
}

export function stopSpeaking(): void {
  if (typeof chrome !== 'undefined' && chrome.tts) chrome.tts.stop()
  window.speechSynthesis?.cancel()
}

/** List available TTS voices (merges chrome.tts + SpeechSynthesis) */
export async function getVoices(): Promise<{ name: string; lang: string; source: 'chrome' | 'web' }[]> {
  const voices: { name: string; lang: string; source: 'chrome' | 'web' }[] = []

  if (typeof chrome !== 'undefined' && chrome.tts) {
    await new Promise<void>((res) => {
      chrome.tts.getVoices((v) => {
        for (const voice of v ?? []) {
          if (voice.voiceName) voices.push({ name: voice.voiceName, lang: voice.lang ?? '', source: 'chrome' })
        }
        res()
      })
    })
  }

  for (const v of window.speechSynthesis?.getVoices() ?? []) {
    if (!ROBOTIC.test(v.name)) voices.push({ name: v.name, lang: v.lang, source: 'web' })
  }

  return voices
}

// ── Internal ──────────────────────────────────────────────────────────────────

function speakWebSpeech(
  text: string,
  lang: string,
  rate: number,
  pitch: number,
  voiceName?: string,
  onDone?: () => void,
): void {
  if (!window.speechSynthesis) { onDone?.(); return }
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = lang
  utterance.rate = rate
  utterance.pitch = pitch
  utterance.volume = 1

  const allVoices = window.speechSynthesis.getVoices()
  if (voiceName) {
    const found = allVoices.find(v => v.name === voiceName)
    if (found) utterance.voice = found
  } else {
    utterance.voice = bestWebVoice(allVoices, lang) ?? null
  }

  utterance.onend = () => onDone?.()
  utterance.onerror = () => onDone?.()
  window.speechSynthesis.speak(utterance)
}

function bestWebVoice(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined {
  const lp = lang.split('-')[0].toLowerCase()
  const isHindi = lp === 'hi'

  return voices
    .filter(v => !ROBOTIC.test(v.name))
    .map(v => {
      const name = v.name.toLowerCase()
      let score = 0
      if (v.lang === lang) score += 80
      else if (v.lang.toLowerCase().startsWith(lp)) score += 40
      else return { v, score: -200 }
      // Google voices in Chrome are actually high quality (online-enhanced)
      if (name.includes('google')) score += isHindi ? 70 : 50
      if (name.includes('natural')) score += 30
      if (name.includes('neural')) score += 30
      if (name.includes('premium')) score += 25
      if (name.includes('online')) score += 20
      if (name.includes('microsoft')) score += 15
      return { v, score }
    })
    .sort((a, b) => b.score - a.score)[0]?.v
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}
