import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Play, Pause, Square, RotateCcw } from 'lucide-react'
import type { FocusSession } from '../../types'
import { sendMessage, formatDuration } from '../../utils/chromeMessaging'

interface Props {
  session: FocusSession | null
  remainingTime?: number
  todayStats?: { count: number; totalTime: number }
}

const PRESET_DURATIONS = [
  { label: '25m', value: 25, icon: '🍅' },
  { label: '45m', value: 45, icon: '⚡' },
  { label: '60m', value: 60, icon: '🎯' },
  { label: '90m', value: 90, icon: '🔥' },
]

export function FocusCard({ session: initialSession, remainingTime: initialRemaining, todayStats }: Props) {
  const [session, setSession] = useState(initialSession)
  const [remaining, setRemaining] = useState(initialRemaining ?? 0)
  const [selectedDuration, setSelectedDuration] = useState(25)

  useEffect(() => {
    if (!session || session.status !== 'running') return

    const interval = setInterval(() => {
      const elapsed = Date.now() - session.startTime
      const rem = Math.max(0, session.duration - elapsed)
      setRemaining(rem)

      if (rem === 0) {
        setSession((s) => s ? { ...s, status: 'completed' } : null)
        clearInterval(interval)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [session])

  const startFocus = async () => {
    const response = await sendMessage<{ session: FocusSession; remainingTime: number }>(
      'CHAT_MESSAGE',
      { message: `Start ${selectedDuration} minute focus session` }
    )
    if (response.success && response.data) {
      // Session will be updated via background
      const res2 = await sendMessage<FocusSession>('GET_FOCUS_SESSION')
      if (res2.data) {
        setSession(res2.data)
        setRemaining(selectedDuration * 60 * 1000)
      }
    }
  }

  const stopFocus = async () => {
    await sendMessage('CHAT_MESSAGE', { message: 'Stop focus mode' })
    setSession(null)
    setRemaining(0)
  }

  const pauseFocus = async () => {
    await sendMessage('CHAT_MESSAGE', { message: 'Pause focus mode' })
    if (session) setSession({ ...session, status: 'paused' })
  }

  const resumeFocus = async () => {
    await sendMessage('CHAT_MESSAGE', { message: 'Resume focus mode' })
    if (session) setSession({ ...session, status: 'running' })
  }

  const progress = session
    ? 1 - remaining / session.duration
    : 0

  const circumference = 2 * Math.PI * 54
  const strokeDashoffset = circumference * (1 - progress)

  return (
    <motion.div
      className="glass-card neon-border p-4"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-ai-personal-assistant-text font-semibold flex items-center gap-2">
          🎯 Focus Mode
        </h3>
        {todayStats && (
          <div className="text-xs text-ai-personal-assistant-muted">
            {todayStats.count} session{todayStats.count !== 1 ? 's' : ''} today
          </div>
        )}
      </div>

      {/* Timer circle */}
      <div className="flex justify-center mb-4">
        <div className="relative">
          <svg width="130" height="130" viewBox="0 0 130 130">
            {/* Background circle */}
            <circle
              cx="65"
              cy="65"
              r="54"
              fill="none"
              stroke="rgba(0, 212, 255, 0.1)"
              strokeWidth="6"
            />
            {/* Progress circle */}
            <motion.circle
              cx="65"
              cy="65"
              r="54"
              fill="none"
              stroke="#00d4ff"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 65 65)"
              style={{ filter: 'drop-shadow(0 0 6px #00d4ff)' }}
              transition={{ duration: 0.5 }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {session ? (
              <>
                <div className="text-2xl font-mono font-bold neon-text">
                  {formatDuration(remaining)}
                </div>
                <div className="text-xs text-ai-personal-assistant-muted capitalize">
                  {session.status}
                </div>
              </>
            ) : (
              <>
                <div className="text-2xl font-mono font-bold text-ai-personal-assistant-muted">
                  {selectedDuration}:00
                </div>
                <div className="text-xs text-ai-personal-assistant-muted">Ready</div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Duration presets (only when no active session) */}
      <AnimatePresence>
        {!session && (
          <motion.div
            className="flex gap-2 justify-center mb-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {PRESET_DURATIONS.map((preset) => (
              <button
                key={preset.value}
                onClick={() => setSelectedDuration(preset.value)}
                className={`flex flex-col items-center px-3 py-2 rounded-lg text-xs transition-all ${
                  selectedDuration === preset.value
                    ? 'bg-ai-personal-assistant-primary/20 border border-ai-personal-assistant-primary/50 text-ai-personal-assistant-primary'
                    : 'bg-ai-personal-assistant-dark/50 border border-ai-personal-assistant-border/30 text-ai-personal-assistant-muted hover:border-ai-personal-assistant-primary/30'
                }`}
              >
                <span>{preset.icon}</span>
                <span className="font-mono mt-0.5">{preset.label}</span>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Controls */}
      <div className="flex gap-2 justify-center">
        {!session ? (
          <button onClick={startFocus} className="ai-personal-assistant-btn-primary flex items-center gap-2 px-6">
            <Play size={14} />
            Start Focus
          </button>
        ) : (
          <>
            {session.status === 'running' ? (
              <button
                onClick={pauseFocus}
                className="ai-personal-assistant-btn flex items-center gap-1.5 text-xs"
              >
                <Pause size={12} />
                Pause
              </button>
            ) : (
              <button
                onClick={resumeFocus}
                className="ai-personal-assistant-btn flex items-center gap-1.5 text-xs"
              >
                <Play size={12} />
                Resume
              </button>
            )}
            <button
              onClick={stopFocus}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border border-ai-personal-assistant-danger/30 text-ai-personal-assistant-danger hover:bg-ai-personal-assistant-danger/10 transition-colors"
            >
              <Square size={12} />
              Stop
            </button>
          </>
        )}
      </div>

      {/* Today's progress */}
      {todayStats && todayStats.totalTime > 0 && (
        <div className="mt-3 pt-3 border-t border-ai-personal-assistant-border/20 text-center">
          <span className="text-xs text-ai-personal-assistant-muted">
            Total focused today: <span className="text-ai-personal-assistant-primary">{formatDuration(todayStats.totalTime)}</span>
          </span>
        </div>
      )}
    </motion.div>
  )
}
