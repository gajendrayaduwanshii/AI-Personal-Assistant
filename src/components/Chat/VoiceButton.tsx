import { useState, useRef, useCallback, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Mic, MicOff, AlertCircle } from 'lucide-react'

interface Props {
  onTranscript: (text: string) => void
  onStateChange?: (isListening: boolean) => void
  disabled?: boolean
  voiceLanguage?: string
}

type PermState = 'unknown' | 'granted' | 'denied' | 'prompt'

export function VoiceButton({ onTranscript, onStateChange, disabled, voiceLanguage }: Props) {
  const [isListening, setIsListening] = useState(false)
  const [permState, setPermState] = useState<PermState>('unknown')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const recognitionRef = useRef<SpeechRecognition | null>(null)

  // Check mic permission on mount
  useEffect(() => {
    checkPermission()
  }, [])

  const checkPermission = async () => {
    try {
      const result = await navigator.permissions.query({ name: 'microphone' as PermissionName })
      setPermState(result.state as PermState)
      result.onchange = () => setPermState(result.state as PermState)
    } catch {
      setPermState('unknown')
    }
  }

  // Request mic access — triggers browser permission dialog
  const requestMicPermission = async (): Promise<boolean> => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // Stop all tracks immediately — we just needed the permission grant
      stream.getTracks().forEach((t) => t.stop())
      setPermState('granted')
      setErrorMsg(null)
      return true
    } catch (err: unknown) {
      const error = err as { name?: string }
      if (error?.name === 'NotAllowedError' || error?.name === 'PermissionDeniedError') {
        setPermState('denied')
        setErrorMsg('Mic blocked. Click the 🔒 lock icon in the address bar → allow microphone.')
      } else if (error?.name === 'NotFoundError') {
        setErrorMsg('No microphone found on this device.')
      } else {
        setErrorMsg('Microphone not available.')
      }
      return false
    }
  }

  const startListening = useCallback(async () => {
    setErrorMsg(null)

    // If permission not yet granted, request it first
    if (permState !== 'granted') {
      const ok = await requestMicPermission()
      if (!ok) return
    }

    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: typeof window.SpeechRecognition }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: typeof window.SpeechRecognition }).webkitSpeechRecognition

    if (!SpeechRecognition) {
      setErrorMsg('Voice not supported in this browser.')
      return
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = false
    recognition.interimResults = true
    recognition.lang = resolveRecognitionLang(voiceLanguage)
    recognition.maxAlternatives = 3

    recognition.onstart = () => {
      setIsListening(true)
      setErrorMsg(null)
      onStateChange?.(true)
    }

    recognition.onresult = (event) => {
      const last = event.results[event.results.length - 1]
      if (last.isFinal) {
        const transcript = last[0].transcript.trim()
        if (transcript) onTranscript(transcript)
        stopListening()
      }
    }

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        setPermState('denied')
        setErrorMsg('Mic blocked. Allow microphone in Chrome settings.')
      } else if (event.error === 'no-speech') {
        setErrorMsg('No speech detected. Try again.')
      } else if (event.error !== 'aborted') {
        setErrorMsg(`Voice error: ${event.error}`)
      }
      stopListening()
    }

    recognition.onend = () => stopListening()

    recognitionRef.current = recognition
    try {
      recognition.start()
    } catch (e) {
      setErrorMsg('Could not start voice recognition.')
      stopListening()
    }
  }, [permState, onTranscript, onStateChange, voiceLanguage])

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try { recognitionRef.current.abort() } catch {}
      recognitionRef.current = null
    }
    setIsListening(false)
    onStateChange?.(false)
  }, [onStateChange])

  const toggle = () => {
    if (isListening) stopListening()
    else startListening()
  }

  const isDenied = permState === 'denied'

  return (
    <div className="relative">
      <motion.button
        onClick={toggle}
        disabled={disabled || isDenied}
        title={
          isDenied
            ? 'Microphone blocked — click the 🔒 lock icon in Chrome address bar to allow'
            : isListening
            ? 'Stop listening'
            : 'Start voice input'
        }
        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
          isDenied
            ? 'bg-ai-personal-assistant-danger/10 border border-ai-personal-assistant-danger/30 cursor-not-allowed opacity-60'
            : isListening
            ? 'bg-ai-personal-assistant-success/20 border border-ai-personal-assistant-success/60'
            : 'bg-ai-personal-assistant-primary/10 border border-ai-personal-assistant-primary/30 hover:bg-ai-personal-assistant-primary/20'
        } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
        whileTap={!disabled && !isDenied ? { scale: 0.9 } : {}}
      >
        <AnimatePresence mode="wait">
          {isDenied ? (
            <motion.div key="denied" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
              <MicOff size={14} className="text-ai-personal-assistant-danger" />
            </motion.div>
          ) : isListening ? (
            <motion.div key="listening" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
              <Mic size={14} className="text-ai-personal-assistant-success" />
            </motion.div>
          ) : (
            <motion.div key="idle" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
              <Mic size={14} className="text-ai-personal-assistant-primary" />
            </motion.div>
          )}
        </AnimatePresence>
      </motion.button>

      {/* Ripple when listening */}
      <AnimatePresence>
        {isListening && (
          <>
            {[1, 2].map((i) => (
              <motion.div
                key={i}
                className="absolute inset-0 rounded-full border border-ai-personal-assistant-success/40 pointer-events-none"
                initial={{ scale: 1, opacity: 0.8 }}
                animate={{ scale: 2 + i * 0.5, opacity: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.5, repeat: Infinity, delay: i * 0.3 }}
              />
            ))}
          </>
        )}
      </AnimatePresence>

      {/* Error / help tooltip */}
      <AnimatePresence>
        {errorMsg && (
          <motion.div
            className="absolute bottom-full mb-2 right-0 w-52 bg-ai-personal-assistant-card border border-ai-personal-assistant-danger/40 text-ai-personal-assistant-text text-[10px] px-2.5 py-2 rounded-lg shadow-lg z-50"
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 5 }}
          >
            <div className="flex items-start gap-1.5">
              <AlertCircle size={11} className="text-ai-personal-assistant-danger mt-0.5 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {isDenied && (
              <div className="mt-1.5 pt-1.5 border-t border-ai-personal-assistant-border/30 text-ai-personal-assistant-muted text-[9px]">
                Chrome → Settings → Privacy → Microphone → Allow this extension
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function resolveRecognitionLang(voiceLanguage?: string): string {
  if (!voiceLanguage) return 'en-IN'
  if (voiceLanguage.startsWith('hi')) return 'hi-IN'
  // en-IN handles Indian accent + Romanized Hindi words better than en-US for Hinglish
  if (voiceLanguage === 'en-US' || voiceLanguage === 'en-GB') return 'en-IN'
  return voiceLanguage
}
