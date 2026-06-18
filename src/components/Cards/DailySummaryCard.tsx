import { motion } from 'framer-motion'
import type { DailySummary } from '../../types'
import { formatDuration } from '../../utils/chromeMessaging'

interface Props {
  summary: DailySummary
}

export function DailySummaryCard({ summary }: Props) {
  const scoreColor =
    summary.productivityScore >= 80
      ? '#10b981'
      : summary.productivityScore >= 60
      ? '#f59e0b'
      : '#ef4444'

  const stats = [
    { label: 'Productivity', value: `${summary.productivityScore}%`, icon: '📊', color: scoreColor },
    { label: 'Focused Work', value: formatDuration(summary.focusedWork), icon: '🎯', color: '#00d4ff' },
    { label: 'Breaks Taken', value: summary.breaksCount.toString(), icon: '☕', color: '#f59e0b' },
    { label: 'Tasks Done', value: `${summary.tasksCompleted}/${summary.tasksTotal}`, icon: '✅', color: '#10b981' },
    { label: 'Most Used', value: summary.topSite, icon: '🌐', color: '#8b5cf6' },
    { label: 'Notes', value: summary.notesCreated.toString(), icon: '📝', color: '#ec4899' },
  ]

  return (
    <motion.div
      className="glass-card neon-border overflow-hidden"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="p-4 pb-3">
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-ai-personal-assistant-text font-semibold flex items-center gap-2">
            📈 Daily Summary
          </h3>
          <span className="text-[10px] text-ai-personal-assistant-muted">
            {new Date(summary.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
          </span>
        </div>

        {/* Overall score */}
        <div
          className="text-4xl font-bold mt-2"
          style={{ color: scoreColor, textShadow: `0 0 20px ${scoreColor}50` }}
        >
          {summary.productivityScore}
          <span className="text-lg">%</span>
        </div>
        <div className="text-xs text-ai-personal-assistant-muted">Overall productivity score</div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-2 px-4 pb-4">
        {stats.map((stat) => (
          <div key={stat.label} className="bg-ai-personal-assistant-dark/50 rounded-lg p-2.5 text-center">
            <div className="text-lg mb-0.5">{stat.icon}</div>
            <div className="font-semibold text-xs" style={{ color: stat.color }}>
              {stat.value}
            </div>
            <div className="text-[9px] text-ai-personal-assistant-muted leading-tight mt-0.5">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Wellness score */}
      <div className="px-4 pb-3">
        <div className="flex items-center justify-between mb-1">
          <span className="text-xs text-ai-personal-assistant-muted">Wellness Score</span>
          <span className="text-xs text-ai-personal-assistant-success">{summary.wellnessScore}%</span>
        </div>
        <div className="h-1.5 bg-ai-personal-assistant-border/20 rounded-full overflow-hidden">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-ai-personal-assistant-success to-emerald-400"
            initial={{ width: 0 }}
            animate={{ width: `${summary.wellnessScore}%` }}
            transition={{ duration: 0.8, delay: 0.3 }}
          />
        </div>
      </div>

      {/* AI Insights */}
      {summary.insights && summary.insights.length > 0 && (
        <div className="px-4 pb-4 border-t border-ai-personal-assistant-border/20 pt-3">
          <div className="text-[10px] text-ai-personal-assistant-muted uppercase tracking-wider mb-2">
            AI Insights
          </div>
          <div className="space-y-1.5">
            {summary.insights.map((insight, i) => (
              <motion.div
                key={i}
                className="flex items-start gap-2 text-xs text-ai-personal-assistant-text/80"
                initial={{ x: -10, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                transition={{ delay: i * 0.1 }}
              >
                <span className="text-ai-personal-assistant-primary mt-0.5 flex-shrink-0">✦</span>
                <span>{insight}</span>
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  )
}
