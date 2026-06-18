import { StorageService } from './storageService'
import { NotificationService } from './notificationService'

interface IdleState {
  state: 'active' | 'idle' | 'locked'
  since: number
  lastActiveTime: number
  continuousActiveMs: number
  continuousIdleMs: number
  totalActiveToday: number
  totalIdleToday: number
  sessionStartTime: number
}

const IDLE_THRESHOLD_SECONDS = 120 // 2 min idle = no keyboard/mouse

const WELLNESS_THRESHOLDS = {
  BREAK_REMINDER_MINUTES: 90,   // Suggest break after 90 min active
  WALK_REMINDER_MINUTES: 120,  // Suggest walk after 2h active
  WATER_REMINDER_MINUTES: 60,  // Water reminder every 60 min
  EYE_REMINDER_MINUTES: 20,    // Eye rest every 20 min (20-20-20 rule)
  STRETCH_REMINDER_MINUTES: 45,// Stretch every 45 min
}

let currentIdleState: IdleState = {
  state: 'active',
  since: Date.now(),
  lastActiveTime: Date.now(),
  continuousActiveMs: 0,
  continuousIdleMs: 0,
  totalActiveToday: 0,
  totalIdleToday: 0,
  sessionStartTime: Date.now(),
}

let lastWellnessReminder: Record<string, number> = {}

export const IdleDetector = {
  async initialize(): Promise<void> {
    // Set idle detection threshold
    chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SECONDS)

    // Listen for idle state changes
    chrome.idle.onStateChanged.addListener(async (state) => {
      await this.handleStateChange(state as 'active' | 'idle' | 'locked')
    })

    // Periodic wellness check every 5 minutes
    chrome.alarms.create('idle_wellness_check', { periodInMinutes: 5 })

    console.log('IdleDetector initialized')
  },

  async handleStateChange(newState: 'active' | 'idle' | 'locked'): Promise<void> {
    const now = Date.now()
    const prevState = currentIdleState.state
    const timeSinceLast = now - currentIdleState.since

    if (prevState === 'active' && (newState === 'idle' || newState === 'locked')) {
      // User became idle/locked
      currentIdleState.continuousActiveMs += timeSinceLast
      currentIdleState.totalActiveToday += timeSinceLast
      currentIdleState.state = newState
      currentIdleState.since = now

      // Notify UI
      await this.broadcastStateChange(newState)

    } else if ((prevState === 'idle' || prevState === 'locked') && newState === 'active') {
      // User came back
      currentIdleState.continuousIdleMs += timeSinceLast
      currentIdleState.totalIdleToday += timeSinceLast
      currentIdleState.state = 'active'
      currentIdleState.since = now
      currentIdleState.lastActiveTime = now

      const idleMinutes = Math.round(timeSinceLast / 60000)

      if (idleMinutes >= 5) {
        // Reset continuous active timer since they took a proper break
        currentIdleState.continuousActiveMs = 0
        await this.showWelcomeBack(idleMinutes)
      }

      // Notify UI
      await this.broadcastStateChange('active')
    }

    await this.saveIdleState()
  },

  async checkWellness(): Promise<void> {
    const settings = await StorageService.getSettings()
    if (!settings.wellnessEnabled) return

    const now = Date.now()
    const continuousActiveMinutes = currentIdleState.continuousActiveMs / 60000
    const totalActiveMinutes = currentIdleState.totalActiveToday / 60000

    if (currentIdleState.state !== 'active') return

    // Check break reminder
    if (continuousActiveMinutes >= WELLNESS_THRESHOLDS.BREAK_REMINDER_MINUTES) {
      if (this.shouldSendReminder('break', 30)) {
        await NotificationService.show('wellness_break', {
          title: '☕ Time for a Break!',
          message: `You've been actively working for ${Math.round(continuousActiveMinutes)} minutes. Take a 5-10 minute break to stay sharp!`,
        })
        lastWellnessReminder['break'] = now
        await this.broadcastWellnessAlert('break', Math.round(continuousActiveMinutes))
      }
    }

    // Walk reminder
    if (continuousActiveMinutes >= WELLNESS_THRESHOLDS.WALK_REMINDER_MINUTES) {
      if (this.shouldSendReminder('walk', 60)) {
        await NotificationService.show('wellness_walk', {
          title: '🚶 Time to Walk!',
          message: `You've been sitting for ${Math.round(continuousActiveMinutes)} minutes. A 5-10 minute walk will boost your energy and focus!`,
        })
        lastWellnessReminder['walk'] = now
        await this.broadcastWellnessAlert('walk', Math.round(continuousActiveMinutes))
      }
    }

    // Water reminder
    if (this.shouldSendReminder('water', settings.waterReminderInterval)) {
      await NotificationService.showWellness('water')
      lastWellnessReminder['water'] = now
      await this.broadcastWellnessAlert('water', 0)
    }

    // Eye reminder (20-20-20 rule)
    if (this.shouldSendReminder('eye', WELLNESS_THRESHOLDS.EYE_REMINDER_MINUTES)) {
      await NotificationService.show('wellness_eye', {
        title: '👁️ 20-20-20 Eye Rule',
        message: 'Look at something 20 feet away for 20 seconds to reduce eye strain.',
      })
      lastWellnessReminder['eye'] = now
    }

    // Stretch reminder
    if (this.shouldSendReminder('stretch', WELLNESS_THRESHOLDS.STRETCH_REMINDER_MINUTES)) {
      await NotificationService.showWellness('stretch')
      lastWellnessReminder['stretch'] = now
    }
  },

  shouldSendReminder(type: string, intervalMinutes: number): boolean {
    const last = lastWellnessReminder[type]
    if (!last) {
      lastWellnessReminder[type] = Date.now()
      return false // Don't fire on first check
    }
    const minutesSinceLast = (Date.now() - last) / 60000
    return minutesSinceLast >= intervalMinutes
  },

  async showWelcomeBack(idleMinutes: number): Promise<void> {
    let message = ''
    if (idleMinutes >= 60) {
      message = `Welcome back! You were away for ${Math.round(idleMinutes / 60 * 10) / 10} hours. Ready to continue?`
    } else if (idleMinutes >= 15) {
      message = `Welcome back! Took a ${idleMinutes}-minute break. Hope you feel refreshed!`
    } else {
      message = `Welcome back! Quick ${idleMinutes}-minute break done.`
    }

    // Broadcast welcome back to UI
    chrome.runtime.sendMessage({
      type: 'IDLE_WELCOME_BACK',
      payload: { message, idleMinutes },
    }).catch(() => {})
  },

  async broadcastStateChange(state: string): Promise<void> {
    chrome.runtime.sendMessage({
      type: 'IDLE_STATE_CHANGED',
      payload: {
        state,
        since: currentIdleState.since,
        continuousActiveMs: currentIdleState.continuousActiveMs,
        continuousIdleMs: currentIdleState.continuousIdleMs,
      },
    }).catch(() => {})
  },

  async broadcastWellnessAlert(type: string, durationMinutes: number): Promise<void> {
    const messages: Record<string, { title: string; message: string }> = {
      break: {
        title: '☕ Break Time',
        message: `You've been active for ${durationMinutes} minutes. Consider a short break!`,
      },
      walk: {
        title: '🚶 Go for a Walk',
        message: `${durationMinutes} minutes of sitting — your body needs movement!`,
      },
      water: {
        title: '💧 Hydration Reminder',
        message: 'Drink a glass of water to stay hydrated and focused.',
      },
    }

    chrome.runtime.sendMessage({
      type: 'WELLNESS_ALERT',
      payload: { alertType: type, ...messages[type], durationMinutes },
    }).catch(() => {})
  },

  getIdleState(): IdleState {
    return { ...currentIdleState }
  },

  async saveIdleState(): Promise<void> {
    await StorageService.saveWellnessData({
      workStreak: Math.round(currentIdleState.continuousActiveMs / 60000),
      lastBreak: currentIdleState.state !== 'active' ? currentIdleState.since : currentIdleState.lastActiveTime,
    })
  },

  getCurrentStats(): {
    state: string
    continuousActiveMinutes: number
    continuousIdleMinutes: number
    totalActiveHours: number
    sessionDurationHours: number
  } {
    const continuousActiveMinutes = Math.round(currentIdleState.continuousActiveMs / 60000)
    const continuousIdleMinutes = Math.round(currentIdleState.continuousIdleMs / 60000)
    const totalActiveHours = parseFloat((currentIdleState.totalActiveToday / 3600000).toFixed(1))
    const sessionDurationHours = parseFloat(((Date.now() - currentIdleState.sessionStartTime) / 3600000).toFixed(1))

    return {
      state: currentIdleState.state,
      continuousActiveMinutes,
      continuousIdleMinutes,
      totalActiveHours,
      sessionDurationHours,
    }
  },
}
