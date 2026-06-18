import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { ExternalLink, Activity, Zap, Power } from 'lucide-react'
import { FloatingAvatar } from '../components/FloatingAvatar/FloatingAvatar'
import { sendMessage } from '../utils/chromeMessaging'
import type { AssistantState, UserSettings } from '../types'

export function Popup() {
  const [state, setState] = useState<AssistantState>('idle')
  const [greeting, setGreeting] = useState('')
  const [stats, setStats] = useState({ score: 0, pending: 0 })
  const [settings, setSettings] = useState<UserSettings | null>(null)
  const [enabled, setEnabled] = useState(true)

  useEffect(() => {
    loadData()
  }, [])

  const loadData = async () => {
    const [greetRes, settingsRes, activityRes, todosRes] = await Promise.all([
      sendMessage<string>('GET_GREETING'),
      sendMessage<UserSettings>('GET_SETTINGS'),
      sendMessage<{ productivityScore: number }>('GET_ACTIVITY'),
      sendMessage<Array<{ completed: boolean }>>('GET_TODOS'),
    ])

    if (greetRes.data) setGreeting(greetRes.data)
    if (settingsRes.data) {
      setSettings(settingsRes.data)
      setEnabled(settingsRes.data.extensionEnabled !== false)
    }
    setStats({
      score: activityRes.data?.productivityScore ?? 0,
      pending: (todosRes.data ?? []).filter((t) => !t.completed).length,
    })
  }

  const toggleExtension = async () => {
    const newVal = !enabled
    setEnabled(newVal)
    setState(newVal ? 'idle' : 'notification')
    await sendMessage('TOGGLE_EXTENSION', { enabled: newVal })
  }

  const openSidePanel = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (tab.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId })
      window.close()
    }
  }

  const currentTime = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })

  return (
    <div
      className="w-[360px] min-h-[480px] bg-ai-personal-assistant-dark bg-grid flex flex-col"
      style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
    >
      {/* Header */}
      <div className="px-5 pt-5 pb-4 border-b border-ai-personal-assistant-border/20">
        <div className="flex items-center gap-4">
          <FloatingAvatar state={state} onClick={() => {}} size="lg" />
          <div className="flex-1">
            <h1 className="text-gradient text-lg font-bold leading-tight">AI Personal Assistant</h1>
            <p className="text-ai-personal-assistant-muted text-xs">Chrome Extension</p>
            <p className="text-ai-personal-assistant-text/60 text-[10px] mt-0.5">{currentTime}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-1">
              <div className={`w-1.5 h-1.5 rounded-full ${enabled ? 'bg-ai-personal-assistant-success animate-pulse' : 'bg-red-500'}`} />
              <span className={`text-[10px] ${enabled ? 'text-ai-personal-assistant-success' : 'text-red-400'}`}>
                {enabled ? 'Online' : 'Off'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Master ON/OFF Toggle — big & prominent */}
      <div className="px-5 py-4 border-b border-ai-personal-assistant-border/15"
        style={{ background: enabled ? 'rgba(0,212,255,0.04)' : 'rgba(239,68,68,0.06)' }}>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-ai-personal-assistant-text text-sm font-semibold">AI Personal Assistant</p>
            <p className="text-ai-personal-assistant-muted text-[10px] mt-0.5">
              {enabled ? 'Active on all pages — robot visible' : 'Disabled — robot hidden on all pages'}
            </p>
          </div>
          <motion.button
            onClick={toggleExtension}
            whileTap={{ scale: 0.92 }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition-all"
            style={{
              background: enabled
                ? 'linear-gradient(135deg, #10b981, #059669)'
                : 'linear-gradient(135deg, #ef4444, #dc2626)',
              color: '#fff',
              boxShadow: enabled
                ? '0 0 16px #10b98155, 0 2px 8px #0006'
                : '0 0 16px #ef444455, 0 2px 8px #0006',
            }}
          >
            <Power size={15} />
            {enabled ? 'ON' : 'OFF'}
          </motion.button>
        </div>

        {/* Toggle visual strip */}
        <div
          className="mt-3 h-1.5 rounded-full overflow-hidden"
          style={{ background: 'rgba(255,255,255,0.06)' }}
        >
          <motion.div
            className="h-full rounded-full"
            animate={{ width: enabled ? '100%' : '0%' }}
            transition={{ duration: 0.4, ease: 'easeInOut' }}
            style={{
              background: 'linear-gradient(90deg, #00d4ff, #10b981)',
            }}
          />
        </div>
      </div>

      {/* Greeting */}
      {greeting && enabled && (
        <div className="px-5 py-2.5 bg-ai-personal-assistant-primary/5 border-b border-ai-personal-assistant-border/10">
          <p className="text-ai-personal-assistant-text text-xs leading-relaxed">{greeting}</p>
        </div>
      )}

      {/* Quick stats */}
      <div className="grid grid-cols-3 gap-2 px-4 py-3">
        {[
          { icon: '📊', label: 'Productivity', value: `${stats.score}%` },
          { icon: '✅', label: 'Pending', value: `${stats.pending} tasks` },
          { icon: '🏙️', label: 'City', value: settings?.city ?? 'Pune' },
        ].map((s) => (
          <div key={s.label} className="glass-card p-2.5 text-center" style={{ opacity: enabled ? 1 : 0.45 }}>
            <div className="text-base">{s.icon}</div>
            <div className="text-ai-personal-assistant-text text-xs font-medium mt-0.5">{s.value}</div>
            <div className="text-ai-personal-assistant-muted text-[9px]">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Quick actions */}
      <div className="px-4 pb-3 space-y-2">
        <p className="text-ai-personal-assistant-muted text-[10px] uppercase tracking-wider">Quick Actions</p>

        {[
          { icon: ExternalLink, label: 'Open Full Dashboard', action: openSidePanel, primary: true },
          { icon: Activity, label: "Today's Activity", action: () => sendMessage('CHAT_MESSAGE', { message: 'Show my activity today' }), primary: false },
          { icon: Zap, label: 'Start Focus Session', action: () => sendMessage('CHAT_MESSAGE', { message: 'Start 25 minute focus session' }), primary: false },
        ].map((item) => {
          const Icon = item.icon
          return (
            <motion.button
              key={item.label}
              onClick={item.action}
              whileTap={{ scale: 0.97 }}
              disabled={!enabled && !item.primary}
              className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm transition-all ${
                item.primary
                  ? 'ai-personal-assistant-btn-primary'
                  : 'glass-card border border-ai-personal-assistant-border/30 text-ai-personal-assistant-text hover:border-ai-personal-assistant-primary/30 disabled:opacity-40'
              }`}
            >
              <Icon size={15} />
              {item.label}
            </motion.button>
          )
        })}
      </div>

      {/* Bottom */}
      <div className="mt-auto px-4 pb-4 pt-2 border-t border-ai-personal-assistant-border/10">
        <div className="flex items-center justify-between text-[10px] text-ai-personal-assistant-muted">
          <span>AI Personal Assistant v1.0.0</span>
          <span className={`text-[10px] font-mono ${enabled ? 'text-ai-personal-assistant-success' : 'text-red-400'}`}>
            {enabled ? '● ACTIVE' : '○ DISABLED'}
          </span>
        </div>
      </div>
    </div>
  )
}
