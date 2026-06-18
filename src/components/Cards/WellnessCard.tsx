import { motion, AnimatePresence } from 'framer-motion'
import { useState, useEffect } from 'react'
import { sendMessage } from '../../utils/chromeMessaging'

interface IdleStats {
  state: 'active' | 'idle' | 'locked'
  continuousActiveMinutes: number
  continuousIdleMinutes: number
  totalActiveHours: number
  sessionDurationHours: number
}

interface WellnessAlert {
  alertType: 'break' | 'walk' | 'water' | 'eye' | 'stretch'
  title: string
  message: string
}

interface Props {
  workDuration?: number
  timeSinceBreak?: number
  wellnessScore?: number
  waterReminders?: number
  recommendations?: string[]
}

const wellnessTips = [
  { type: 'break', icon: '☕', text: 'Take a 5-min break', color: '#f59e0b' },
  { type: 'water', icon: '💧', text: 'Drink water now', color: '#00d4ff' },
  { type: 'walk', icon: '🚶', text: 'Go for a short walk', color: '#10b981' },
  { type: 'stretch', icon: '🧘', text: 'Do light stretching', color: '#8b5cf6' },
  { type: 'eye', icon: '👁️', text: 'Eye rest (20-20-20)', color: '#ec4899' },
]

export function WellnessCard({ workDuration = 0, timeSinceBreak = 0, wellnessScore = 85, waterReminders = 0, recommendations = [] }: Props) {
  const [idleStats, setIdleStats] = useState<IdleStats | null>(null)
  const [activeAlert, setActiveAlert] = useState<WellnessAlert | null>(null)
  const [dismissed, setDismissed] = useState<string[]>([])

  useEffect(() => {
    loadIdleStats()

    // Listen for wellness alerts from background
    const listener = (message: { type: string; payload: WellnessAlert }) => {
      if (message.type === 'WELLNESS_ALERT') {
        setActiveAlert(message.payload)
      }
      if (message.type === 'IDLE_STATE_CHANGED') {
        loadIdleStats()
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    const interval = setInterval(loadIdleStats, 30000) // refresh every 30s

    return () => {
      chrome.runtime.onMessage.removeListener(listener)
      clearInterval(interval)
    }
  }, [])

  const loadIdleStats = async () => {
    const res = await sendMessage<IdleStats>('GET_IDLE_STATS')
    if (res.success && res.data) setIdleStats(res.data)
  }

  const scoreColor = wellnessScore >= 80 ? '#10b981' : wellnessScore >= 60 ? '#f59e0b' : '#ef4444'

  const getStateIcon = (state: string) => {
    if (state === 'active') return '🟢'
    if (state === 'idle') return '🟡'
    return '🔒'
  }

  const getStateText = (state: string, minutes: number) => {
    if (state === 'active') return `Active for ${minutes}m`
    if (state === 'idle') return `Away for ${minutes}m`
    return 'Screen locked'
  }

  return (
    <motion.div
      className="glass-card neon-border overflow-hidden"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Alert banner */}
      <AnimatePresence>
        {activeAlert && !dismissed.includes(activeAlert.alertType) && (
          <motion.div
            className="bg-ai-personal-assistant-warning/10 border-b border-ai-personal-assistant-warning/30 px-4 py-3"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-ai-personal-assistant-warning">{activeAlert.title}</div>
                <div className="text-[10px] text-ai-personal-assistant-muted mt-0.5">{activeAlert.message}</div>
              </div>
              <button
                onClick={() => setDismissed([...dismissed, activeAlert.alertType])}
                className="text-ai-personal-assistant-muted hover:text-ai-personal-assistant-text text-xs flex-shrink-0"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-ai-personal-assistant-text font-semibold flex items-center gap-2">
            🌿 Wellness
          </h3>
          <div
            className="text-sm font-bold"
            style={{ color: scoreColor }}
          >
            {wellnessScore}%
          </div>
        </div>

        {/* System Activity Status */}
        {idleStats && (
          <motion.div
            className="bg-ai-personal-assistant-dark/60 rounded-lg p-3 mb-3 border border-ai-personal-assistant-border/30"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-ai-personal-assistant-muted">System Status</span>
              <span className="text-xs flex items-center gap-1">
                {getStateIcon(idleStats.state)}
                <span className={idleStats.state === 'active' ? 'text-ai-personal-assistant-success' : 'text-ai-personal-assistant-warning'}>
                  {idleStats.state.charAt(0).toUpperCase() + idleStats.state.slice(1)}
                </span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div className="bg-ai-personal-assistant-card/50 rounded p-1.5">
                <div className="text-ai-personal-assistant-muted">Continuous work</div>
                <div className="text-ai-personal-assistant-text font-medium">
                  {idleStats.continuousActiveMinutes}m
                  {idleStats.continuousActiveMinutes >= 90 && (
                    <span className="text-ai-personal-assistant-warning ml-1">⚠️</span>
                  )}
                </div>
              </div>
              <div className="bg-ai-personal-assistant-card/50 rounded p-1.5">
                <div className="text-ai-personal-assistant-muted">Total today</div>
                <div className="text-ai-personal-assistant-primary font-medium">{idleStats.totalActiveHours}h</div>
              </div>
            </div>

            {/* Smart message based on activity */}
            {idleStats.continuousActiveMinutes >= 120 && (
              <motion.div
                className="mt-2 text-[10px] text-ai-personal-assistant-warning bg-ai-personal-assistant-warning/10 rounded p-1.5"
                animate={{ opacity: [0.7, 1, 0.7] }}
                transition={{ duration: 2, repeat: Infinity }}
              >
                🚶 You've been working {idleStats.continuousActiveMinutes}m straight — go for a walk!
              </motion.div>
            )}
            {idleStats.continuousActiveMinutes >= 90 && idleStats.continuousActiveMinutes < 120 && (
              <div className="mt-2 text-[10px] text-ai-personal-assistant-warning/80 bg-ai-personal-assistant-warning/5 rounded p-1.5">
                ☕ {idleStats.continuousActiveMinutes}m active — consider a short break soon
              </div>
            )}
            {idleStats.continuousIdleMinutes >= 10 && idleStats.state !== 'active' && (
              <div className="mt-2 text-[10px] text-ai-personal-assistant-success bg-ai-personal-assistant-success/5 rounded p-1.5">
                😌 Away for {idleStats.continuousIdleMinutes}m — rest is important!
              </div>
            )}
          </motion.div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          {[
            { label: 'Work time', value: `${workDuration}m`, icon: '⏱️' },
            { label: 'Since break', value: `${timeSinceBreak}m`, icon: '☕' },
            { label: 'Hydration', value: `${waterReminders}×`, icon: '💧' },
          ].map((stat) => (
            <div key={stat.label} className="bg-ai-personal-assistant-dark/50 rounded-lg p-2 text-center">
              <div className="text-base mb-0.5">{stat.icon}</div>
              <div className="text-ai-personal-assistant-text text-xs font-medium">{stat.value}</div>
              <div className="text-ai-personal-assistant-muted text-[10px]">{stat.label}</div>
            </div>
          ))}
        </div>

        {/* Wellness tips */}
        <div>
          <div className="text-[10px] text-ai-personal-assistant-muted uppercase tracking-wider mb-2">
            Quick Actions
          </div>
          <div className="flex flex-wrap gap-1.5">
            {wellnessTips.map((tip) => (
              <button
                key={tip.type}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] border transition-all"
                style={{
                  borderColor: `${tip.color}30`,
                  color: tip.color,
                  backgroundColor: `${tip.color}10`,
                }}
                onClick={() => {
                  // Mark wellness action
                }}
              >
                <span>{tip.icon}</span>
                <span>{tip.text}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Recommendations */}
        {recommendations.length > 0 && (
          <div className="mt-3 pt-3 border-t border-ai-personal-assistant-border/20 space-y-1">
            {recommendations.slice(0, 2).map((rec, i) => (
              <div key={i} className="text-[10px] text-ai-personal-assistant-muted flex items-start gap-1.5">
                <span className="text-ai-personal-assistant-primary mt-0.5">→</span>
                <span>{rec}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  )
}
