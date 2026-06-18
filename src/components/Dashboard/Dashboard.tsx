import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  MessageSquare, LayoutDashboard, CheckSquare, Clock,
  Activity, FileText, Settings, Zap
} from 'lucide-react'
import { ChatInterface } from '../Chat/ChatInterface'
import { TodoCard } from '../Cards/TodoCard'
import { FocusCard } from '../Cards/FocusCard'
import { AnalyticsCard } from '../Cards/AnalyticsCard'
import { WellnessCard } from '../Cards/WellnessCard'
import { DailySummaryCard } from '../Cards/DailySummaryCard'
import { FloatingAvatar } from '../FloatingAvatar/FloatingAvatar'
import { SettingsPanel } from './SettingsPanel'
import type { AssistantState, Todo, FocusSession, ActivityData, DailySummary, UserSettings } from '../../types'
import { sendMessage } from '../../utils/chromeMessaging'

type Tab = 'chat' | 'dashboard' | 'tasks' | 'focus' | 'activity' | 'notes' | 'settings'

interface DashboardData {
  todos: Todo[]
  focusSession: FocusSession | null
  activityStats: {
    productivityScore: number
    totalTime: number
    productiveTime: number
    distractionTime: number
    topSites: ActivityData[]
  } | null
  dailySummary: DailySummary | null
  settings: UserSettings | null
}

const NAV_ITEMS: { id: Tab; icon: React.ComponentType<{ size: number }>; label: string }[] = [
  { id: 'chat', icon: MessageSquare, label: 'Chat' },
  { id: 'dashboard', icon: LayoutDashboard, label: 'Home' },
  { id: 'tasks', icon: CheckSquare, label: 'Tasks' },
  { id: 'focus', icon: Zap, label: 'Focus' },
  { id: 'activity', icon: Activity, label: 'Activity' },
  { id: 'notes', icon: FileText, label: 'Notes' },
  { id: 'settings', icon: Settings, label: 'Settings' },
]

export function Dashboard() {
  const [activeTab, setActiveTab] = useState<Tab>('chat')
  const [assistantState, setAssistantState] = useState<AssistantState>('idle')
  const [data, setData] = useState<DashboardData>({
    todos: [],
    focusSession: null,
    activityStats: null,
    dailySummary: null,
    settings: null,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadAllData()

    const interval = setInterval(loadAllData, 60000)
    return () => clearInterval(interval)
  }, [])

  const loadAllData = async () => {
    try {
      const [todosRes, focusRes, activityRes, settingsRes] = await Promise.all([
        sendMessage<Todo[]>('GET_TODOS'),
        sendMessage<FocusSession>('GET_FOCUS_SESSION'),
        sendMessage<{ productivityScore: number; totalTime: number; productiveTime: number; distractionTime: number; topSites: ActivityData[] }>('GET_ACTIVITY'),
        sendMessage<UserSettings>('GET_SETTINGS'),
      ])

      setData({
        todos: todosRes.data ?? [],
        focusSession: focusRes.data ?? null,
        activityStats: activityRes.data ?? null,
        dailySummary: null,
        settings: settingsRes.data ?? null,
      })
    } catch (err) {
      console.error('Dashboard load error:', err)
    } finally {
      setLoading(false)
    }
  }

  const loadSummary = async () => {
    const res = await sendMessage<DailySummary>('GET_DAILY_SUMMARY')
    if (res.data) {
      setData((d) => ({ ...d, dailySummary: res.data! }))
    }
  }

  useEffect(() => {
    if (activeTab === 'dashboard') loadSummary()
  }, [activeTab])

  const currentTime = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })

  const currentDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  return (
    <div className="flex flex-col h-screen bg-ai-personal-assistant-dark bg-grid overflow-hidden">
      {/* Header */}
      <div
        className="flex items-center justify-between px-4 border-b border-ai-personal-assistant-border/30"
        style={{
          paddingTop: '10px',
          paddingBottom: '10px',
          background: 'linear-gradient(180deg, rgba(10,22,40,0.98) 0%, rgba(10,22,40,0.80) 100%)',
        }}
      >
        <div className="flex items-center gap-3">
          {/* Avatar with overflow visible so label doesn't clip */}
          <div style={{ overflow: 'visible', paddingBottom: 14 }}>
            <FloatingAvatar
              state={assistantState}
              onClick={() => setActiveTab('chat')}
              size="sm"
            />
          </div>
          <div>
            <div className="text-ai-personal-assistant-text font-semibold text-sm flex items-center gap-1.5">
              AI Personal Assistant
              <span className="w-1.5 h-1.5 rounded-full bg-ai-personal-assistant-success animate-pulse" />
            </div>
            <div className="text-ai-personal-assistant-muted text-[10px]">{currentTime}</div>
          </div>
        </div>

        <div className="text-right">
          <div className="text-ai-personal-assistant-text text-xs font-medium">{data.settings?.name ?? 'User'}</div>
          <div className="text-ai-personal-assistant-muted text-[9px]">{currentDate.split(',')[0]}</div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {activeTab === 'chat' && (
            <motion.div
              key="chat"
              className="h-full"
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 20 }}
            >
              <ChatInterface onStateChange={setAssistantState} />
            </motion.div>
          )}

          {activeTab === 'dashboard' && (
            <motion.div
              key="dashboard"
              className="h-full overflow-y-auto p-3 space-y-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              {/* Quick stats row */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    label: 'Tasks',
                    value: data.todos.filter((t) => !t.completed).length,
                    suffix: 'pending',
                    icon: '✅',
                    color: '#10b981',
                  },
                  {
                    label: 'Productivity',
                    value: data.activityStats?.productivityScore ?? 0,
                    suffix: '%',
                    icon: '📊',
                    color: '#00d4ff',
                  },
                  {
                    label: 'Focus',
                    value: data.focusSession ? 'Active' : 'Off',
                    suffix: '',
                    icon: '🎯',
                    color: data.focusSession ? '#10b981' : '#64748b',
                  },
                ].map((stat) => (
                  <div key={stat.label} className="glass-card p-2.5 text-center">
                    <div className="text-lg">{stat.icon}</div>
                    <div className="font-bold text-sm" style={{ color: stat.color }}>
                      {stat.value}{stat.suffix}
                    </div>
                    <div className="text-[9px] text-ai-personal-assistant-muted">{stat.label}</div>
                  </div>
                ))}
              </div>

              {data.dailySummary && <DailySummaryCard summary={data.dailySummary} />}

              {data.activityStats && (
                <AnalyticsCard
                  {...data.activityStats}
                />
              )}

              <WellnessCard />
            </motion.div>
          )}

          {activeTab === 'tasks' && (
            <motion.div
              key="tasks"
              className="h-full overflow-y-auto p-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <TodoCard
                todos={data.todos}
                onUpdate={(todos) => setData((d) => ({ ...d, todos }))}
              />
            </motion.div>
          )}

          {activeTab === 'focus' && (
            <motion.div
              key="focus"
              className="h-full overflow-y-auto p-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <FocusCard session={data.focusSession} />
            </motion.div>
          )}

          {activeTab === 'activity' && (
            <motion.div
              key="activity"
              className="h-full overflow-y-auto p-3 space-y-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <WellnessCard />
              {data.activityStats ? (
                <AnalyticsCard {...data.activityStats} />
              ) : (
                <div className="glass-card p-8 text-center text-ai-personal-assistant-muted text-sm">
                  No activity tracked yet today
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'notes' && (
            <motion.div
              key="notes"
              className="h-full overflow-y-auto p-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <NotesTab />
            </motion.div>
          )}

          {activeTab === 'settings' && (
            <motion.div
              key="settings"
              className="h-full overflow-y-auto p-3"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
            >
              <SettingsPanel
                settings={data.settings}
                onSave={(s) => {
                  setData((d) => ({ ...d, settings: { ...(d.settings ?? {} as UserSettings), ...s } }))
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom navigation */}
      <div className="border-t border-ai-personal-assistant-border/30 bg-ai-personal-assistant-dark/90 backdrop-blur-sm">
        <div className="flex items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const isActive = activeTab === item.id
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex-1 flex flex-col items-center py-2 transition-all ${
                  isActive
                    ? 'text-ai-personal-assistant-primary'
                    : 'text-ai-personal-assistant-muted hover:text-ai-personal-assistant-text'
                }`}
              >
                <Icon size={16} />
                <span className="text-[9px] mt-0.5">{item.label}</span>
                {isActive && (
                  <motion.div
                    className="w-4 h-0.5 rounded-full bg-ai-personal-assistant-primary mt-0.5"
                    layoutId="nav-indicator"
                  />
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function NotesTab() {
  const [notes, setNotes] = useState<Array<{ id: string; title: string; content: string; createdAt: number }>>([])
  const [search, setSearch] = useState('')

  useEffect(() => {
    sendMessage<typeof notes>('GET_NOTES').then((res) => {
      if (res.data) setNotes(res.data)
    })
  }, [])

  const filtered = notes.filter(
    (n) =>
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      n.content.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-3">
      <input
        type="text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search notes..."
        className="input-ai-personal-assistant text-sm w-full"
      />

      {filtered.length === 0 ? (
        <div className="text-center py-8 text-ai-personal-assistant-muted text-sm">
          {notes.length === 0
            ? "No notes yet. Say 'Create a note' to AI Personal Assistant!"
            : 'No notes match your search'}
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((note) => (
            <motion.div
              key={note.id}
              className="glass-card p-3 card-hover cursor-pointer"
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <div className="text-ai-personal-assistant-text text-sm font-medium mb-1">{note.title}</div>
              <div className="text-ai-personal-assistant-muted text-xs line-clamp-2">{note.content}</div>
              <div className="text-ai-personal-assistant-muted/60 text-[9px] mt-1.5">
                {new Date(note.createdAt).toLocaleDateString()}
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
