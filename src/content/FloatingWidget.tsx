import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import type { AssistantState } from '../types'
import { sendMessage } from '../utils/chromeMessaging'

interface Notification {
  id: string
  title: string
  message: string
  type: 'wellness' | 'reminder' | 'focus' | 'idle'
}

export function FloatingWidget() {
  const [isExpanded, setIsExpanded] = useState(false)
  const [state, setState] = useState<AssistantState>('idle')
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [input, setInput] = useState('')
  const [reply, setReply] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [idleState, setIdleState] = useState<string>('active')
  const [continuousMinutes, setContinuousMinutes] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Listen for background messages
    const listener = (message: {
      type: string
      payload: {
        message?: string
        title?: string
        alertType?: string
        state?: string
        continuousActiveMs?: number
        idleMinutes?: number
      }
    }) => {
      if (message.type === 'WELLNESS_ALERT') {
        const notif: Notification = {
          id: `n_${Date.now()}`,
          title: message.payload.title ?? 'Wellness',
          message: message.payload.message ?? '',
          type: 'wellness',
        }
        setNotifications((n) => [...n, notif].slice(-3))
        setState('notification')
        setTimeout(() => setState('idle'), 5000)
        // Auto-dismiss after 8s
        setTimeout(() => {
          setNotifications((n) => n.filter((x) => x.id !== notif.id))
        }, 8000)
      }

      if (message.type === 'IDLE_STATE_CHANGED') {
        setIdleState(message.payload.state ?? 'active')
        setContinuousMinutes(Math.round((message.payload.continuousActiveMs ?? 0) / 60000))
      }

      if (message.type === 'IDLE_WELCOME_BACK') {
        const notif: Notification = {
          id: `n_${Date.now()}`,
          title: '👋 Welcome back!',
          message: message.payload.message ?? '',
          type: 'idle',
        }
        setNotifications((n) => [...n, notif].slice(-3))
        setTimeout(() => {
          setNotifications((n) => n.filter((x) => x.id !== notif.id))
        }, 5000)
      }
    }

    chrome.runtime.onMessage.addListener(listener)
    return () => chrome.runtime.onMessage.removeListener(listener)
  }, [])

  const sendQuickMessage = async (text: string) => {
    if (!text.trim()) return
    setInput('')
    setIsLoading(true)
    setState('thinking')

    const res = await sendMessage<{ message: string }>('CHAT_MESSAGE', { message: text })
    if (res.data) {
      setReply(res.data.message.slice(0, 150) + (res.data.message.length > 150 ? '...' : ''))
      setState('speaking')
      speakText(res.data.message)
      setTimeout(() => {
        setState('idle')
        setTimeout(() => setReply(''), 3000)
      }, 3000)
    } else {
      setState('idle')
    }
    setIsLoading(false)
  }

  const speakText = (text: string) => {
    window.speechSynthesis?.cancel()
    const utterance = new SpeechSynthesisUtterance(text.slice(0, 150))
    utterance.rate = 1.0
    window.speechSynthesis?.speak(utterance)
  }

  const stateColor: Record<AssistantState, string> = {
    idle: '#00d4ff',
    listening: '#10b981',
    thinking: '#f59e0b',
    speaking: '#8b5cf6',
    notification: '#ef4444',
  }

  const color = stateColor[state]

  return (
    <div className="ai-personal-assistant-widget" style={{ pointerEvents: 'all' }}>
      {/* Notification stack */}
      <div style={{ position: 'absolute', bottom: '70px', right: 0, width: '260px' }}>
        <AnimatePresence>
          {notifications.map((notif) => (
            <motion.div
              key={notif.id}
              initial={{ opacity: 0, x: 50, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 50, scale: 0.9 }}
              style={{
                background: 'rgba(10, 22, 40, 0.95)',
                border: '1px solid rgba(0,212,255,0.3)',
                borderRadius: '12px',
                padding: '10px 12px',
                marginBottom: '8px',
                backdropFilter: 'blur(10px)',
                boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
              }}
            >
              <div style={{ color: '#00d4ff', fontSize: '11px', fontWeight: 600, marginBottom: '3px' }}>
                {notif.title}
              </div>
              <div style={{ color: '#94a3b8', fontSize: '10px', lineHeight: 1.4 }}>{notif.message}</div>
              <button
                onClick={() => setNotifications((n) => n.filter((x) => x.id !== notif.id))}
                style={{ position: 'absolute', top: '6px', right: '8px', background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '12px' }}
              >
                ✕
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Reply bubble */}
      <AnimatePresence>
        {reply && !isExpanded && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.9 }}
            style={{
              position: 'absolute',
              bottom: '70px',
              right: '0',
              width: '240px',
              background: 'rgba(10,22,40,0.95)',
              border: '1px solid rgba(0,212,255,0.3)',
              borderRadius: '12px',
              padding: '10px 12px',
              backdropFilter: 'blur(10px)',
            }}
          >
            <div style={{ color: '#e2e8f0', fontSize: '11px', lineHeight: 1.5 }}>{reply}</div>
            <div style={{ color: '#00d4ff', fontSize: '9px', marginTop: '4px' }}>AI Personal Assistant</div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Expanded chat panel */}
      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 20 }}
            style={{
              position: 'absolute',
              bottom: '70px',
              right: '0',
              width: '280px',
              background: 'rgba(10,22,40,0.97)',
              border: '1px solid rgba(0,212,255,0.3)',
              borderRadius: '16px',
              backdropFilter: 'blur(12px)',
              boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
              overflow: 'hidden',
            }}
          >
            {/* Widget header */}
            <div style={{
              padding: '12px 14px',
              borderBottom: '1px solid rgba(0,212,255,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <div style={{ color: '#00d4ff', fontSize: '13px', fontWeight: 600 }}>AI Personal Assistant</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {/* Activity indicator */}
                <div style={{
                  fontSize: '9px',
                  color: idleState === 'active' ? '#10b981' : '#f59e0b',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px',
                }}>
                  <div style={{
                    width: '5px', height: '5px', borderRadius: '50%',
                    background: idleState === 'active' ? '#10b981' : '#f59e0b',
                  }} />
                  {idleState === 'active' ? `Active ${continuousMinutes}m` : 'Away'}
                </div>
                <button
                  onClick={() => setIsExpanded(false)}
                  style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: '14px' }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Wellness bar if long active streak */}
            {continuousMinutes >= 90 && idleState === 'active' && (
              <div style={{
                padding: '6px 14px',
                background: 'rgba(245,158,11,0.1)',
                borderBottom: '1px solid rgba(245,158,11,0.2)',
                fontSize: '10px',
                color: '#f59e0b',
              }}>
                ⚠️ Working {continuousMinutes}m — {continuousMinutes >= 120 ? 'please take a walk!' : 'consider a break!'}
              </div>
            )}

            {/* Reply area */}
            {reply && (
              <div style={{
                padding: '10px 14px',
                borderBottom: '1px solid rgba(0,212,255,0.1)',
                color: '#e2e8f0',
                fontSize: '11px',
                lineHeight: 1.5,
              }}>
                {reply}
              </div>
            )}

            {/* Quick actions */}
            <div style={{ padding: '8px 12px', display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
              {[
                { label: '🌤️ Weather', msg: "What's the weather?" },
                { label: '✅ Tasks', msg: 'Show my tasks' },
                { label: '🎯 Focus', msg: 'Start focus mode' },
                { label: '📊 Activity', msg: 'How productive today?' },
              ].map((a) => (
                <button
                  key={a.label}
                  onClick={() => sendQuickMessage(a.msg)}
                  className="ai-personal-assistant-btn"
                  style={{
                    fontSize: '10px',
                    padding: '4px 10px',
                    background: 'rgba(0,212,255,0.08)',
                    border: '1px solid rgba(0,212,255,0.25)',
                    color: '#00d4ff',
                    borderRadius: '12px',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  {a.label}
                </button>
              ))}
            </div>

            {/* Input */}
            <div style={{
              padding: '8px 12px',
              borderTop: '1px solid rgba(0,212,255,0.1)',
              display: 'flex',
              gap: '6px',
            }}>
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendQuickMessage(input)}
                placeholder="Ask AI Personal Assistant..."
                style={{
                  flex: 1,
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(0,212,255,0.2)',
                  borderRadius: '8px',
                  padding: '6px 10px',
                  color: '#e2e8f0',
                  fontSize: '11px',
                  outline: 'none',
                  fontFamily: 'inherit',
                }}
              />
              <button
                onClick={() => sendQuickMessage(input)}
                disabled={isLoading || !input.trim()}
                style={{
                  background: 'rgba(0,212,255,0.15)',
                  border: '1px solid rgba(0,212,255,0.4)',
                  borderRadius: '8px',
                  color: '#00d4ff',
                  cursor: 'pointer',
                  padding: '0 10px',
                  fontSize: '12px',
                }}
              >
                {isLoading ? '...' : '↑'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main floating button */}
      <motion.button
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          width: '52px',
          height: '52px',
          borderRadius: '50%',
          background: `radial-gradient(circle at 35% 35%, ${color}30, rgba(5,11,20,1))`,
          border: `2px solid ${color}`,
          boxShadow: `0 0 20px ${color}40, 0 4px 15px rgba(0,0,0,0.5)`,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          animation: 'pulseGlow 3s ease-in-out infinite',
        }}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.9 }}
      >
        {/* AI Personal Assistant avatar SVG */}
        <svg width="28" height="28" viewBox="0 0 60 60" fill="none">
          <polygon
            points="30,5 52,17 52,43 30,55 8,43 8,17"
            stroke={color}
            strokeWidth="2"
            fill="none"
            opacity="0.6"
          />
          <circle cx="30" cy="30" r="12" stroke={color} strokeWidth="2" fill={`${color}15`} />
          <circle cx="30" cy="30" r="5" fill={color} opacity="0.9" />
          {[0, 60, 120, 180, 240, 300].map((angle) => {
            const rad = (angle * Math.PI) / 180
            return (
              <line
                key={angle}
                x1={30 + 12 * Math.cos(rad)}
                y1={30 + 12 * Math.sin(rad)}
                x2={30 + 22 * Math.cos(rad)}
                y2={30 + 22 * Math.sin(rad)}
                stroke={color}
                strokeWidth="1"
                opacity="0.5"
              />
            )
          })}
        </svg>

        {/* State indicator dot */}
        {notifications.length > 0 && (
          <div style={{
            position: 'absolute',
            top: '-2px',
            right: '-2px',
            width: '16px',
            height: '16px',
            borderRadius: '50%',
            background: '#ef4444',
            border: '2px solid rgba(5,11,20,1)',
            fontSize: '9px',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
          }}>
            {notifications.length}
          </div>
        )}

        {/* Active streak warning dot */}
        {continuousMinutes >= 90 && notifications.length === 0 && (
          <div style={{
            position: 'absolute',
            top: '-2px',
            right: '-2px',
            width: '12px',
            height: '12px',
            borderRadius: '50%',
            background: '#f59e0b',
            border: '2px solid rgba(5,11,20,1)',
          }} />
        )}
      </motion.button>
    </div>
  )
}
