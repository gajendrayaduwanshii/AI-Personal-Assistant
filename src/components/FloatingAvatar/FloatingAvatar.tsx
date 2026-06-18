import { motion, AnimatePresence } from 'framer-motion'
import type { AssistantState } from '../../types'

interface Props {
  state: AssistantState
  onClick: () => void
  size?: 'sm' | 'md' | 'lg'
}

const stateColors: Record<AssistantState, string> = {
  idle: '#00d4ff',
  listening: '#10b981',
  thinking: '#f59e0b',
  speaking: '#8b5cf6',
  notification: '#ef4444',
}

const stateLabels: Record<AssistantState, string> = {
  idle: 'Ready',
  listening: 'Listening...',
  thinking: 'Thinking...',
  speaking: 'Speaking...',
  notification: 'Alert',
}

const sizeMap = {
  sm: { box: 54, orb: 44, label: false },
  md: { box: 74, orb: 58, label: true },
  lg: { box: 96, orb: 76, label: true },
}

export function FloatingAvatar({ state, onClick, size = 'md' }: Props) {
  const color = stateColors[state]
  const dims = sizeMap[size]
  const active = state === 'listening' || state === 'speaking' || state === 'notification'

  return (
    <button
      type="button"
      aria-label={`AI assistant: ${stateLabels[state]}`}
      className="relative flex items-center justify-center cursor-pointer select-none"
      style={{
        width: dims.box,
        height: dims.box + (dims.label ? 18 : 0),
        border: 0,
        padding: 0,
        background: 'transparent',
        overflow: 'visible',
      }}
      onClick={onClick}
    >
      <motion.span
        className="absolute rounded-full"
        style={{
          width: dims.orb + 24,
          height: dims.orb + 24,
          background: `radial-gradient(circle, ${color}33 0%, ${color}12 45%, transparent 72%)`,
          filter: 'blur(10px)',
        }}
        animate={{ scale: active ? [1, 1.22, 1] : [1, 1.08, 1], opacity: [0.8, 0.45, 0.8] }}
        transition={{ duration: active ? 1.2 : 2.8, repeat: Infinity, ease: 'easeInOut' }}
      />

      <AnimatePresence>
        {active && (
          <motion.span
            className="absolute rounded-full"
            style={{
              width: dims.orb + 16,
              height: dims.orb + 16,
              border: `1px solid ${color}`,
              boxShadow: `0 0 20px ${color}55`,
            }}
            initial={{ scale: 0.75, opacity: 0 }}
            animate={{ scale: [0.85, 1.4], opacity: [0.5, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.1, repeat: Infinity, ease: 'easeOut' }}
          />
        )}
      </AnimatePresence>

      <motion.span
        className="relative rounded-full flex items-center justify-center"
        style={{
          width: dims.orb,
          height: dims.orb,
          background:
            'radial-gradient(circle at 32% 24%, rgba(255,255,255,.95) 0 8%, transparent 9%), linear-gradient(145deg, rgba(15,31,58,.98), rgba(5,11,20,.98))',
          border: `1px solid ${color}66`,
          boxShadow: `inset 8px 8px 18px rgba(255,255,255,.08), inset -10px -10px 18px rgba(0,0,0,.45), 0 0 18px ${color}55`,
        }}
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.93 }}
        animate={{
          y: active ? [0, -4, 0] : [1, -2, 1],
          rotate: state === 'thinking' ? [-2, 2, -2] : 0,
        }}
        transition={{ duration: active ? 1.4 : 3.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <motion.span
          className="absolute rounded-full"
          style={{
            width: dims.orb * 0.58,
            height: dims.orb * 0.34,
            background: 'rgba(4,10,22,.96)',
            border: '1px solid rgba(255,255,255,.08)',
            boxShadow: 'inset 0 1px 8px rgba(255,255,255,.08)',
          }}
        >
          <motion.span
            className="absolute rounded-full"
            style={{
              left: '28%',
              top: '42%',
              width: dims.orb * 0.08,
              height: dims.orb * 0.08,
              background: color,
              boxShadow: `0 0 8px ${color}, 0 0 16px ${color}99`,
            }}
            animate={{ scaleY: state === 'thinking' ? [1, 0.2, 1] : [1, 1, 0.12, 1] }}
            transition={{ duration: state === 'thinking' ? 1.1 : 4.8, repeat: Infinity }}
          />
          <motion.span
            className="absolute rounded-full"
            style={{
              right: '28%',
              top: '42%',
              width: dims.orb * 0.08,
              height: dims.orb * 0.08,
              background: color,
              boxShadow: `0 0 8px ${color}, 0 0 16px ${color}99`,
            }}
            animate={{ scaleY: state === 'thinking' ? [1, 0.2, 1] : [1, 1, 0.12, 1] }}
            transition={{ duration: state === 'thinking' ? 1.1 : 4.8, repeat: Infinity, delay: 0.16 }}
          />
        </motion.span>

        <motion.span
          className="absolute rounded-full"
          style={{
            bottom: dims.orb * 0.18,
            width: dims.orb * 0.18,
            height: dims.orb * 0.18,
            background: `radial-gradient(circle, #fff 0 10%, ${color} 42%, ${color}88 100%)`,
            boxShadow: `0 0 10px ${color}, 0 0 20px ${color}99`,
          }}
          animate={{ scale: state === 'thinking' ? [1, 1.28, 1] : [1, 1.12, 1] }}
          transition={{ duration: state === 'thinking' ? 0.9 : 2.2, repeat: Infinity }}
        />
      </motion.span>

      {dims.label && (
        <motion.span
          className="absolute text-[9px] font-mono whitespace-nowrap"
          style={{
            bottom: -2,
            color,
            textShadow: `0 0 6px ${color}`,
          }}
          animate={{ opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 2, repeat: Infinity }}
        >
          {stateLabels[state]}
        </motion.span>
      )}
    </button>
  )
}
