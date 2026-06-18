import { motion } from 'framer-motion'
import type { Message } from '../../types'
import { WeatherCard } from '../Cards/WeatherCard'
import { TodoCard } from '../Cards/TodoCard'
import { FocusCard } from '../Cards/FocusCard'
import { AnalyticsCard } from '../Cards/AnalyticsCard'
import { DailySummaryCard } from '../Cards/DailySummaryCard'
import { WellnessCard } from '../Cards/WellnessCard'
import { formatRelativeTime } from '../../utils/chromeMessaging'
import type { WeatherData, Todo, FocusSession, ActivityData, DailySummary } from '../../types'

interface Props {
  message: Message
}

export function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user'

  const renderCard = () => {
    if (!message.cardType || message.cardType === 'text' || !message.cardData) return null

    const data = message.cardData as Record<string, unknown>

    switch (message.cardType) {
      case 'weather':
        return <WeatherCard data={data as WeatherData} />

      case 'todo':
        return <TodoCard todos={(data.todos as Todo[]) ?? []} newTodoId={data.newTodoId as string} />

      case 'focus':
        return (
          <FocusCard
            session={data.session as FocusSession | null}
            remainingTime={data.remainingTime as number}
            todayStats={data.todayStats as { count: number; totalTime: number }}
          />
        )

      case 'analytics':
        if (data.empty) {
          return (
            <div className="glass-card p-4 text-center text-ai-personal-assistant-muted text-xs">
              No activity data yet. Start browsing!
            </div>
          )
        }
        return (
          <AnalyticsCard
            productivityScore={(data.productivityScore as number) ?? 0}
            totalTime={(data.totalTime as number) ?? 0}
            productiveTime={(data.productiveTime as number) ?? 0}
            distractionTime={(data.distractionTime as number) ?? 0}
            topSites={(data.topSites as ActivityData[]) ?? []}
            focusSessions={data.focusSessions as number}
            totalFocusTime={data.totalFocusTime as number}
          />
        )

      case 'summary':
        return <DailySummaryCard summary={data as DailySummary} />

      case 'wellness':
        return (
          <WellnessCard
            workDuration={(data.workDuration as number) ?? 0}
            timeSinceBreak={(data.timeSinceBreak as number) ?? 0}
            wellnessScore={(data.wellnessScore as number) ?? 85}
            waterReminders={(data.waterReminders as number) ?? 0}
            recommendations={(data.recommendations as string[]) ?? []}
          />
        )

      default:
        return null
    }
  }

  return (
    <motion.div
      className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-3`}
      initial={{ opacity: 0, y: 10, x: isUser ? 10 : -10 }}
      animate={{ opacity: 1, y: 0, x: 0 }}
      transition={{ duration: 0.2 }}
    >
      <div className={`max-w-[88%] ${isUser ? '' : 'flex flex-col gap-2'}`}>
        {/* Avatar for assistant */}
        {!isUser && (
          <div className="flex items-start gap-2">
            <div
              className="w-6 h-6 rounded-full flex-shrink-0 flex items-center justify-center text-[10px] mt-0.5"
              style={{
                background: 'radial-gradient(circle, rgba(0,212,255,0.3), rgba(5,11,20,1))',
                border: '1px solid rgba(0,212,255,0.4)',
              }}
            >
              J
            </div>
            <div>
              {/* Typing indicator */}
              {message.isTyping ? (
                <div className="bg-ai-personal-assistant-card border border-ai-personal-assistant-border/30 rounded-2xl rounded-tl-sm px-4 py-3">
                  <div className="flex gap-1 items-center">
                    {[0, 1, 2].map((i) => (
                      <motion.div
                        key={i}
                        className="w-1.5 h-1.5 rounded-full bg-ai-personal-assistant-primary"
                        animate={{ y: [0, -4, 0] }}
                        transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <div className="bg-ai-personal-assistant-card border border-ai-personal-assistant-border/30 rounded-2xl rounded-tl-sm px-3 py-2.5">
                  <p className="text-ai-personal-assistant-text text-sm leading-relaxed whitespace-pre-wrap">
                    {message.content}
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {isUser && (
          <div
            className="px-3 py-2.5 rounded-2xl rounded-tr-sm text-sm"
            style={{
              background: 'linear-gradient(135deg, rgba(0,212,255,0.15), rgba(0,153,204,0.1))',
              border: '1px solid rgba(0,212,255,0.25)',
            }}
          >
            <p className="text-ai-personal-assistant-text leading-relaxed">{message.content}</p>
          </div>
        )}

        {/* Card */}
        {!isUser && !message.isTyping && renderCard() && (
          <div className="ml-8">{renderCard()}</div>
        )}

        {/* Timestamp */}
        {!message.isTyping && (
          <div className={`text-[9px] text-ai-personal-assistant-muted/60 mt-0.5 ${isUser ? 'text-right' : 'ml-8'}`}>
            {formatRelativeTime(message.timestamp)}
          </div>
        )}
      </div>
    </motion.div>
  )
}
