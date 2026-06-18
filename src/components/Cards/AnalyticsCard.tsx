import { motion } from 'framer-motion'
import type { ActivityData } from '../../types'
import { formatDuration } from '../../utils/chromeMessaging'

interface Props {
  productivityScore: number
  totalTime: number
  productiveTime: number
  distractionTime: number
  topSites: ActivityData[]
  focusSessions?: number
  totalFocusTime?: number
}

const categoryColors = {
  productive: '#10b981',
  neutral: '#f59e0b',
  distraction: '#ef4444',
}

export function AnalyticsCard({
  productivityScore,
  totalTime,
  productiveTime,
  distractionTime,
  topSites,
  focusSessions = 0,
  totalFocusTime = 0,
}: Props) {
  const neutralTime = Math.max(0, totalTime - productiveTime - distractionTime)

  const circumference = 2 * Math.PI * 40
  const scoreOffset = circumference * (1 - productivityScore / 100)

  const scoreColor =
    productivityScore >= 80
      ? '#10b981'
      : productivityScore >= 60
      ? '#f59e0b'
      : '#ef4444'

  return (
    <motion.div
      className="glass-card neon-border overflow-hidden"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="p-4 pb-2">
        <h3 className="text-ai-personal-assistant-text font-semibold mb-3 flex items-center gap-2">
          📊 Today's Activity
        </h3>

        {/* Score + time breakdown */}
        <div className="flex items-center gap-4">
          {/* Score circle */}
          <div className="relative flex-shrink-0">
            <svg width="90" height="90" viewBox="0 0 90 90">
              <circle cx="45" cy="45" r="40" fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="6" />
              <motion.circle
                cx="45"
                cy="45"
                r="40"
                fill="none"
                stroke={scoreColor}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={scoreOffset}
                transform="rotate(-90 45 45)"
                style={{ filter: `drop-shadow(0 0 4px ${scoreColor})` }}
                initial={{ strokeDashoffset: circumference }}
                animate={{ strokeDashoffset: scoreOffset }}
                transition={{ duration: 1, ease: 'easeOut' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <div className="text-xl font-bold" style={{ color: scoreColor }}>
                {productivityScore}%
              </div>
              <div className="text-[9px] text-ai-personal-assistant-muted">Score</div>
            </div>
          </div>

          {/* Time stats */}
          <div className="flex-1 space-y-2">
            {[
              { label: 'Productive', time: productiveTime, color: categoryColors.productive, pct: totalTime > 0 ? Math.round(productiveTime / totalTime * 100) : 0 },
              { label: 'Neutral', time: neutralTime, color: categoryColors.neutral, pct: totalTime > 0 ? Math.round(neutralTime / totalTime * 100) : 0 },
              { label: 'Distraction', time: distractionTime, color: categoryColors.distraction, pct: totalTime > 0 ? Math.round(distractionTime / totalTime * 100) : 0 },
            ].map((item) => (
              <div key={item.label}>
                <div className="flex justify-between text-[10px] mb-0.5">
                  <span style={{ color: item.color }}>{item.label}</span>
                  <span className="text-ai-personal-assistant-muted">{formatDuration(item.time)}</span>
                </div>
                <div className="h-1 bg-ai-personal-assistant-border/20 rounded-full overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ backgroundColor: item.color }}
                    initial={{ width: 0 }}
                    animate={{ width: `${item.pct}%` }}
                    transition={{ duration: 0.8, delay: 0.2 }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Focus sessions row */}
      {(focusSessions > 0 || totalFocusTime > 0) && (
        <div className="px-4 py-2 bg-ai-personal-assistant-primary/5 border-t border-ai-personal-assistant-border/20">
          <div className="flex items-center justify-between text-xs">
            <span className="text-ai-personal-assistant-muted flex items-center gap-1.5">
              🎯 Focus sessions
            </span>
            <span className="text-ai-personal-assistant-primary">
              {focusSessions} sessions · {formatDuration(totalFocusTime)}
            </span>
          </div>
        </div>
      )}

      {/* Top sites */}
      {topSites.length > 0 && (
        <div className="px-4 pb-4 pt-2">
          <div className="text-[10px] text-ai-personal-assistant-muted uppercase tracking-wider mb-2">
            Top Sites
          </div>
          <div className="space-y-1.5">
            {topSites.slice(0, 5).map((site) => {
              const pct = totalTime > 0 ? (site.timeSpent / totalTime) * 100 : 0
              return (
                <div key={site.domain}>
                  <div className="flex items-center gap-2 mb-0.5">
                    <div
                      className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                      style={{ backgroundColor: categoryColors[site.category] }}
                    />
                    <span className="text-ai-personal-assistant-text text-xs flex-1 truncate">{site.domain}</span>
                    <span className="text-ai-personal-assistant-muted text-[10px] flex-shrink-0">
                      {formatDuration(site.timeSpent)}
                    </span>
                  </div>
                  <div className="h-0.5 bg-ai-personal-assistant-border/20 rounded-full overflow-hidden ml-3.5">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ backgroundColor: categoryColors[site.category] }}
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.6, delay: 0.1 }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </motion.div>
  )
}
