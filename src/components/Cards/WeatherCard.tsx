import { motion } from 'framer-motion'
import type { WeatherData } from '../../types'
import { getWeatherIcon } from '../../utils/chromeMessaging'

interface Props {
  data: WeatherData
}

export function WeatherCard({ data }: Props) {
  return (
    <motion.div
      className="glass-card neon-border overflow-hidden"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="p-4 pb-2">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-0.5">
              <span className="text-2xl">{getWeatherIcon(data.icon)}</span>
              <div>
                <h3 className="text-ai-personal-assistant-text font-semibold">
                  {data.city}, {data.country}
                </h3>
                <p className="text-ai-personal-assistant-muted text-xs capitalize">{data.description}</p>
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-3xl font-bold neon-text">{data.temperature}°C</div>
            <div className="text-xs text-ai-personal-assistant-muted">Feels like {data.feelsLike}°C</div>
          </div>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-3 gap-2 px-4 pb-3">
        {[
          { label: 'Humidity', value: `${data.humidity}%`, icon: '💧' },
          { label: 'Wind', value: `${data.windSpeed} m/s`, icon: '💨' },
          { label: 'Visibility', value: `${data.visibility} km`, icon: '👁️' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-ai-personal-assistant-dark/50 rounded-lg p-2 text-center"
          >
            <div className="text-base mb-0.5">{stat.icon}</div>
            <div className="text-ai-personal-assistant-text text-xs font-medium">{stat.value}</div>
            <div className="text-ai-personal-assistant-muted text-[10px]">{stat.label}</div>
          </div>
        ))}
      </div>

      {/* Forecast */}
      {data.forecast && data.forecast.length > 0 && (
        <div className="border-t border-ai-personal-assistant-border/30 px-4 py-3">
          <div className="text-[10px] text-ai-personal-assistant-muted uppercase tracking-wider mb-2">
            5-Day Forecast
          </div>
          <div className="flex gap-2 overflow-x-auto">
            {data.forecast.slice(0, 5).map((day) => (
              <div
                key={day.date}
                className="flex-shrink-0 text-center bg-ai-personal-assistant-dark/50 rounded-lg px-3 py-2 min-w-[56px]"
              >
                <div className="text-ai-personal-assistant-muted text-[10px] truncate">{day.day.slice(0, 3)}</div>
                <div className="text-base my-0.5">{getWeatherIcon(day.icon)}</div>
                <div className="text-ai-personal-assistant-primary text-xs font-medium">{day.maxTemp}°</div>
                <div className="text-ai-personal-assistant-muted text-[10px]">{day.minTemp}°</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  )
}
