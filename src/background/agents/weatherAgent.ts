import type { AgentResponse, WeatherData, WeatherForecast } from '../../types'
import type { UserSettings } from '../../types'

export class WeatherAgent {
  private settings: UserSettings

  constructor(settings: UserSettings) {
    this.settings = settings
  }

  async execute(entities: Record<string, string>): Promise<AgentResponse> {
    const city = entities.city || this.settings.city || 'Pune'
    const isForecast = entities.forecast === 'true' || entities.type === 'forecast'

    try {
      const apiKey = this.settings.weatherApiKey
      if (!apiKey) {
        return {
          success: true,
          message: this.getMockWeatherMessage(city),
          cardType: 'weather',
          cardData: this.getMockWeatherData(city),
          agentUsed: 'weather',
        }
      }

      const weatherData = await this.fetchWeather(city, apiKey, isForecast)

      return {
        success: true,
        message: this.formatWeatherMessage(weatherData),
        cardType: 'weather',
        cardData: weatherData,
        agentUsed: 'weather',
      }
    } catch (error) {
      return {
        success: false,
        message: `I couldn't fetch the weather for ${city}. Please check your weather API key in settings.`,
        agentUsed: 'weather',
        error: String(error),
      }
    }
  }

  private async fetchWeather(city: string, apiKey: string, includeForecast: boolean): Promise<WeatherData> {
    const currentUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric`
    const currentRes = await fetch(currentUrl)

    if (!currentRes.ok) throw new Error(`Weather API error: ${currentRes.status}`)

    const current = await currentRes.json()

    const weatherData: WeatherData = {
      city: current.name,
      country: current.sys.country,
      temperature: Math.round(current.main.temp),
      feelsLike: Math.round(current.main.feels_like),
      humidity: current.main.humidity,
      description: current.weather[0].description,
      icon: current.weather[0].icon,
      windSpeed: current.wind.speed,
      pressure: current.main.pressure,
      visibility: current.visibility / 1000,
    }

    if (includeForecast) {
      const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric&cnt=40`
      const forecastRes = await fetch(forecastUrl)
      if (forecastRes.ok) {
        const forecastData = await forecastRes.json()
        weatherData.forecast = this.processForecast(forecastData.list)
      }
    }

    return weatherData
  }

  private processForecast(list: Array<Record<string, unknown>>): WeatherForecast[] {
    const dailyMap = new Map<string, { temps: number[]; descriptions: string[]; icons: string[] }>()

    list.forEach((item: Record<string, unknown>) => {
      const date = new Date((item.dt as number) * 1000)
      const dateStr = date.toISOString().split('T')[0]
      const main = item.main as Record<string, number>
      const weather = (item.weather as Array<Record<string, string>>)[0]

      if (!dailyMap.has(dateStr)) {
        dailyMap.set(dateStr, { temps: [], descriptions: [], icons: [] })
      }

      const dayData = dailyMap.get(dateStr)!
      dayData.temps.push(main.temp)
      dayData.descriptions.push(weather.description)
      dayData.icons.push(weather.icon)
    })

    return Array.from(dailyMap.entries())
      .slice(0, 5)
      .map(([date, data]) => ({
        date,
        day: new Date(date).toLocaleDateString('en-US', { weekday: 'long' }),
        minTemp: Math.round(Math.min(...data.temps)),
        maxTemp: Math.round(Math.max(...data.temps)),
        description: data.descriptions[Math.floor(data.descriptions.length / 2)],
        icon: data.icons[Math.floor(data.icons.length / 2)],
      }))
  }

  private formatWeatherMessage(data: WeatherData): string {
    const timeOfDay = this.getTimeOfDay()
    return `${timeOfDay}! The weather in ${data.city}, ${data.country} is currently ${data.description} with a temperature of ${data.temperature}°C (feels like ${data.feelsLike}°C). Humidity is ${data.humidity}% and wind speed is ${data.windSpeed} m/s.`
  }

  private getTimeOfDay(): string {
    const hour = new Date().getHours()
    if (hour < 12) return 'Good morning'
    if (hour < 17) return 'Good afternoon'
    return 'Good evening'
  }

  private getMockWeatherMessage(city: string): string {
    return `The weather in ${city} today is partly cloudy with a temperature of 28°C. Humidity is 65% with a gentle breeze. Configure your Weather API key in settings for real-time data.`
  }

  private getMockWeatherData(city: string): WeatherData {
    return {
      city,
      country: 'IN',
      temperature: 28,
      feelsLike: 30,
      humidity: 65,
      description: 'partly cloudy',
      icon: '02d',
      windSpeed: 3.5,
      pressure: 1013,
      visibility: 10,
      forecast: [
        { date: new Date().toISOString().split('T')[0], day: 'Today', minTemp: 22, maxTemp: 32, description: 'partly cloudy', icon: '02d' },
        { date: new Date(Date.now() + 86400000).toISOString().split('T')[0], day: 'Tomorrow', minTemp: 21, maxTemp: 30, description: 'light rain', icon: '10d' },
        { date: new Date(Date.now() + 172800000).toISOString().split('T')[0], day: 'Wednesday', minTemp: 23, maxTemp: 31, description: 'clear sky', icon: '01d' },
      ],
    }
  }
}
