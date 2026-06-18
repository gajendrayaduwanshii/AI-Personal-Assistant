import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Save, Eye, EyeOff, CheckCircle, XCircle, Loader } from 'lucide-react'
import type { UserSettings } from '../../types'
import { sendMessage } from '../../utils/chromeMessaging'
import { speak, stopSpeaking } from '../../utils/tts'

interface Props {
  settings: UserSettings | null
  onSave: (settings: Partial<UserSettings>) => void
}

type OllamaStatus = 'idle' | 'checking' | 'ok' | 'error'

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="glass-card p-4 space-y-3">
    <h3 className="text-ai-personal-assistant-primary text-xs font-semibold uppercase tracking-wider">{title}</h3>
    {children}
  </div>
)

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <label className="block text-ai-personal-assistant-muted text-xs mb-1">{label}</label>
    {children}
  </div>
)

export function SettingsPanel({ settings, onSave }: Props) {
  const [form, setForm] = useState<Partial<UserSettings>>(settings ?? {})
  const [showKey, setShowKey] = useState(false)
  const [showWeatherKey, setShowWeatherKey] = useState(false)
  const [saved, setSaved] = useState(false)
  const [ollamaStatus, setOllamaStatus] = useState<OllamaStatus>('idle')
  const [ollamaModels, setOllamaModels] = useState<string[]>([])
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])

  const isOllama = form.aiProvider === 'ollama'

  useEffect(() => {
    if (isOllama) checkOllama()
  }, [isOllama, form.ollamaBaseUrl])

  useEffect(() => {
    const loadVoices = () => setVoices(window.speechSynthesis?.getVoices() ?? [])
    loadVoices()
    window.speechSynthesis?.addEventListener('voiceschanged', loadVoices)
    return () => window.speechSynthesis?.removeEventListener('voiceschanged', loadVoices)
  }, [])

  const update = <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
  }

  const save = async () => {
    await sendMessage('SAVE_SETTINGS', { settings: form })
    onSave(form)
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const checkOllama = async () => {
    setOllamaStatus('checking')
    const baseUrl = form.ollamaBaseUrl || 'http://localhost:11434'
    try {
      const res = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(3000) })
      if (res.ok) {
        const data = await res.json()
        const models = (data.models ?? []).map((m: { name: string }) => m.name)
        setOllamaModels(models)
        setOllamaStatus('ok')
        // Auto-select first model if none set
        if (!form.model && models.length > 0) update('model', models[0])
      } else {
        setOllamaStatus('error')
      }
    } catch {
      setOllamaStatus('error')
    }
  }

  const testVoice = () => {
    const lang = form.voiceLanguage || 'en-IN'
    const isHindi = lang.startsWith('hi')
    const testText = isHindi
      ? `Namaste ${form.name ?? ''}! Main aapka AI Personal Assistant hoon. Aaj kaisa chal raha hai?`
      : `Hello ${form.name ?? ''}! I'm your AI Personal Assistant. Ready to help you stay productive!`
    speak(testText, {
      lang,
      rate: form.voiceRate ?? 0.9,
      pitch: form.voicePitch ?? 1.0,
      voiceName: form.voiceName,
    })
  }

  const autoPickVoice = () => {
    const lang = form.voiceLanguage || 'en-IN'
    const isHindi = lang.startsWith('hi')
    const lp = lang.split('-')[0]
    const ranked = voices
      .filter(v => !(/espeak|flite|festival|compact/i.test(v.name)))
      .map(v => {
        const name = v.name.toLowerCase()
        let score = 0
        if (v.lang === lang) score += 80
        else if (v.lang.startsWith(lp)) score += 40
        else return { v, score: -200 }
        if (isHindi && name.includes('google')) score += 50
        if (!isHindi && name.includes('google')) score -= 30
        if (name.includes('natural')) score += 30
        if (name.includes('neural')) score += 30
        if (name.includes('premium')) score += 25
        if (name.includes('online')) score += 20
        if (name.includes('microsoft')) score += 15
        return { v, score }
      })
      .sort((a, b) => b.score - a.score)
    const best = ranked[0]?.v
    if (best) update('voiceName', best.name)
  }

  const modelPlaceholder =
    form.aiProvider === 'openai' ? 'gpt-4o' :
    form.aiProvider === 'gemini' ? 'gemini-1.5-pro' :
    form.aiProvider === 'ollama' ? 'qwen2.5:1.5b' :
    'claude-sonnet-4-6'

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-ai-personal-assistant-text font-semibold flex items-center gap-2">
          ⚙️ Settings
        </h2>
        <motion.button
          onClick={save}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
            saved
              ? 'bg-ai-personal-assistant-success/20 border border-ai-personal-assistant-success/40 text-ai-personal-assistant-success'
              : 'ai-personal-assistant-btn-primary'
          }`}
          whileTap={{ scale: 0.95 }}
        >
          <Save size={12} />
          {saved ? 'Saved!' : 'Save'}
        </motion.button>
      </div>

      {/* Profile */}
      <Section title="Profile">
        <Field label="Your Name">
          <input
            type="text"
            value={form.name ?? ''}
            onChange={(e) => update('name', e.target.value)}
            placeholder="Your name"
            className="input-ai-personal-assistant text-sm"
          />
        </Field>
        <Field label="Default City (for weather)">
          <input
            type="text"
            value={form.city ?? ''}
            onChange={(e) => update('city', e.target.value)}
            placeholder="e.g., Pune"
            className="input-ai-personal-assistant text-sm"
          />
        </Field>
        <Field label="Language">
          <select
            value={form.language ?? 'en'}
            onChange={(e) => update('language', e.target.value as UserSettings['language'])}
            className="input-ai-personal-assistant text-sm"
          >
            <option value="en">English</option>
            <option value="hi">Hindi</option>
            <option value="hinglish">Hinglish</option>
          </select>
        </Field>
      </Section>

      {/* AI Provider */}
      <Section title="AI Provider">
        <Field label="Provider">
          <select
            value={form.aiProvider ?? 'ollama'}
            onChange={(e) => {
              update('aiProvider', e.target.value as UserSettings['aiProvider'])
              // Reset model to provider default
              const defaults: Record<string, string> = {
                ollama: 'qwen2.5:1.5b',
                claude: 'claude-sonnet-4-6',
                openai: 'gpt-4o',
                gemini: 'gemini-1.5-pro',
              }
              update('model', defaults[e.target.value] ?? '')
            }}
            className="input-ai-personal-assistant text-sm"
          >
            <option value="ollama">🖥️ Ollama (Local — Free, No Key Needed)</option>
            <option value="claude">☁️ Claude (Anthropic)</option>
            <option value="openai">☁️ OpenAI GPT</option>
            <option value="gemini">☁️ Google Gemini</option>
          </select>
        </Field>

        {/* ── OLLAMA-SPECIFIC SECTION ── */}
        <AnimatePresence>
          {isOllama && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="space-y-3"
            >
              {/* Status banner */}
              <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs ${
                ollamaStatus === 'ok'
                  ? 'bg-ai-personal-assistant-success/10 border border-ai-personal-assistant-success/30 text-ai-personal-assistant-success'
                  : ollamaStatus === 'error'
                  ? 'bg-ai-personal-assistant-danger/10 border border-ai-personal-assistant-danger/30 text-ai-personal-assistant-danger'
                  : ollamaStatus === 'checking'
                  ? 'bg-ai-personal-assistant-primary/10 border border-ai-personal-assistant-primary/30 text-ai-personal-assistant-primary'
                  : 'bg-ai-personal-assistant-card border border-ai-personal-assistant-border/30 text-ai-personal-assistant-muted'
              }`}>
                {ollamaStatus === 'ok' && <><CheckCircle size={12} /> Ollama connected — {ollamaModels.length} model{ollamaModels.length !== 1 ? 's' : ''} found</>}
                {ollamaStatus === 'error' && <><XCircle size={12} /> Ollama not running. Run: <code className="font-mono bg-ai-personal-assistant-dark/60 px-1 rounded">ollama serve</code></>}
                {ollamaStatus === 'checking' && <><Loader size={12} className="animate-spin" /> Checking Ollama...</>}
                {ollamaStatus === 'idle' && 'Configure Ollama below'}
              </div>

              <Field label="Ollama Base URL">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={form.ollamaBaseUrl ?? 'http://localhost:11434'}
                    onChange={(e) => update('ollamaBaseUrl', e.target.value)}
                    placeholder="http://localhost:11434"
                    className="input-ai-personal-assistant text-sm flex-1"
                  />
                  <button
                    onClick={checkOllama}
                    className="ai-personal-assistant-btn text-xs px-3 flex-shrink-0"
                  >
                    Test
                  </button>
                </div>
              </Field>

              {/* Model selection — dropdown if models found, else text input */}
              {ollamaModels.length > 0 ? (
                <Field label="Select Model">
                  <select
                    value={form.model ?? 'qwen2.5:1.5b'}
                    onChange={(e) => update('model', e.target.value)}
                    className="input-ai-personal-assistant text-sm"
                  >
                    {ollamaModels.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <p className="text-ai-personal-assistant-muted text-[10px] mt-1">
                    Recommended: qwen2.5:1.5b (fast) · llama3.2:3b (smarter)
                  </p>
                </Field>
              ) : (
                <Field label="Model Name">
                  <input
                    type="text"
                    value={form.model ?? 'qwen2.5:1.5b'}
                    onChange={(e) => update('model', e.target.value)}
                    placeholder="qwen2.5:1.5b"
                    className="input-ai-personal-assistant text-sm"
                  />
                </Field>
              )}

              {/* Setup guide */}
              <div className="bg-ai-personal-assistant-dark/60 rounded-lg p-3 space-y-1.5 text-[10px] text-ai-personal-assistant-muted">
                <div className="text-ai-personal-assistant-text text-xs font-medium mb-1">Ollama Setup</div>
                {[
                  { step: '1', cmd: 'curl -fsSL https://ollama.com/install.sh | sh', label: 'Install Ollama' },
                  { step: '2', cmd: 'ollama pull qwen2.5:1.5b', label: 'Download model (900MB)' },
                  { step: '3', cmd: 'OLLAMA_ORIGINS="chrome-extension://*" ollama serve', label: 'Start Ollama for Chrome extension' },
                ].map((s) => (
                  <div key={s.step} className="flex items-start gap-2">
                    <span className="text-ai-personal-assistant-primary font-mono">{s.step}.</span>
                    <div>
                      <div className="text-ai-personal-assistant-muted">{s.label}</div>
                      <code className="font-mono text-ai-personal-assistant-text/70 bg-ai-personal-assistant-card/50 px-1 py-0.5 rounded text-[9px]">
                        {s.cmd}
                      </code>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Cloud provider fields (API key + model) */}
        {!isOllama && (
          <>
            <Field label="AI Model">
              <input
                type="text"
                value={form.model ?? ''}
                onChange={(e) => update('model', e.target.value)}
                placeholder={modelPlaceholder}
                className="input-ai-personal-assistant text-sm"
              />
            </Field>
            <Field label="API Key">
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={form.apiKey ?? ''}
                  onChange={(e) => update('apiKey', e.target.value)}
                  placeholder="Enter your API key"
                  className="input-ai-personal-assistant text-sm pr-9"
                />
                <button
                  onClick={() => setShowKey(!showKey)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-ai-personal-assistant-muted hover:text-ai-personal-assistant-text"
                >
                  {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </Field>
          </>
        )}
      </Section>

      {/* Weather */}
      <Section title="Weather">
        <Field label="OpenWeatherMap API Key">
          <div className="relative">
            <input
              type={showWeatherKey ? 'text' : 'password'}
              value={form.weatherApiKey ?? ''}
              onChange={(e) => update('weatherApiKey', e.target.value)}
              placeholder="Free at openweathermap.org"
              className="input-ai-personal-assistant text-sm pr-9"
            />
            <button
              onClick={() => setShowWeatherKey(!showWeatherKey)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-ai-personal-assistant-muted hover:text-ai-personal-assistant-text"
            >
              {showWeatherKey ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
          </div>
        </Field>
      </Section>

      {/* Wellness */}
      <Section title="Wellness & Productivity">
        <div className="space-y-2.5">
          {[
            { label: 'Wellness Reminders', key: 'wellnessEnabled' as const },
            { label: 'Activity Tracking', key: 'activityTrackingEnabled' as const },
            { label: 'Voice Enabled', key: 'voiceEnabled' as const },
            { label: 'Live Listening Mode', key: 'alwaysListenEnabled' as const },
            { label: 'Proactive Check-ins', key: 'proactiveChatEnabled' as const },
            { label: 'Focus Notifications', key: 'focusNotifications' as const },
          ].map((toggle) => (
            <div key={toggle.key} className="flex items-center justify-between">
              <span className="text-ai-personal-assistant-text text-xs">{toggle.label}</span>
              <button
                onClick={() => update(toggle.key, !form[toggle.key])}
                className={`w-9 h-5 rounded-full transition-colors relative ${
                  form[toggle.key] ? 'bg-ai-personal-assistant-primary' : 'bg-ai-personal-assistant-border/40'
                }`}
              >
                <div
                  className={`w-3.5 h-3.5 rounded-full bg-white absolute top-0.5 transition-transform ${
                    form[toggle.key] ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>

        <Field label={`Break Reminder: ${form.breakInterval ?? 90} min`}>
          <input
            type="range" min="30" max="180" step="15"
            value={form.breakInterval ?? 90}
            onChange={(e) => update('breakInterval', parseInt(e.target.value))}
            className="w-full accent-ai-personal-assistant-primary"
          />
        </Field>

        <Field label={`Water Reminder: every ${form.waterReminderInterval ?? 60} min`}>
          <input
            type="range" min="30" max="120" step="15"
            value={form.waterReminderInterval ?? 60}
            onChange={(e) => update('waterReminderInterval', parseInt(e.target.value))}
            className="w-full accent-ai-personal-assistant-primary"
          />
        </Field>

        <Field label={`AI Personal Assistant Check-in: every ${form.proactiveChatInterval ?? 45} min`}>
          <input
            type="range" min="15" max="120" step="15"
            value={form.proactiveChatInterval ?? 45}
            onChange={(e) => update('proactiveChatInterval', parseInt(e.target.value))}
            className="w-full accent-ai-personal-assistant-primary"
          />
        </Field>
      </Section>

      {/* Voice */}
      <Section title="Voice">
        <Field label="Voice Language">
          <select
            value={form.voiceLanguage ?? 'en-IN'}
            onChange={(e) => {
              update('voiceLanguage', e.target.value)
              // Reset voice name so auto-pick triggers for new language
              update('voiceName', '')
            }}
            className="input-ai-personal-assistant text-sm"
          >
            <option value="en-IN">English India (Hinglish friendly)</option>
            <option value="hi-IN">Hindi India</option>
            <option value="en-US">English US</option>
          </select>
        </Field>

        <Field label="Assistant Voice">
          <div className="flex gap-2">
            <select
              value={form.voiceName ?? ''}
              onChange={(e) => update('voiceName', e.target.value)}
              className="input-ai-personal-assistant text-sm flex-1"
            >
              <option value="">Auto-select best voice</option>
              {voices
                .filter(v => !(/espeak|flite|festival|compact/i.test(v.name)))
                .map((voice) => (
                  <option key={`${voice.name}-${voice.lang}`} value={voice.name}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
            </select>
            <button
              onClick={autoPickVoice}
              className="ai-personal-assistant-btn text-[10px] px-2.5 flex-shrink-0 whitespace-nowrap"
              title="Auto-detect best voice for selected language"
            >
              Auto
            </button>
          </div>
          {form.voiceName && (
            <p className="text-ai-personal-assistant-success text-[10px] mt-1">
              ✓ Using: {form.voiceName}
            </p>
          )}
        </Field>

        <Field label={`Voice Speed: ${form.voiceRate ?? 0.88}x`}>
          <input
            type="range" min="0.7" max="1.3" step="0.05"
            value={form.voiceRate ?? 0.88}
            onChange={(e) => update('voiceRate', parseFloat(e.target.value))}
            className="w-full accent-ai-personal-assistant-primary"
          />
        </Field>

        <Field label={`Voice Pitch: ${form.voicePitch ?? 0.9}`}>
          <input
            type="range" min="0.7" max="1.3" step="0.05"
            value={form.voicePitch ?? 0.9}
            onChange={(e) => update('voicePitch', parseFloat(e.target.value))}
            className="w-full accent-ai-personal-assistant-primary"
          />
        </Field>

        <div className="flex gap-2">
          <button onClick={testVoice} className="ai-personal-assistant-btn text-xs px-3 py-2 flex-1">
            🔊 Test Voice
          </button>
          <button
            onClick={stopSpeaking}
            className="ai-personal-assistant-btn text-xs px-3 py-2"
            title="Stop speaking"
          >
            ⏹ Stop
          </button>
        </div>
        <p className="text-ai-personal-assistant-muted text-[10px]">
          Tip: For Hinglish, try "en-IN" language with Auto voice pick
        </p>
      </Section>

      {/* Work Hours */}
      <Section title="Work Hours">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Work Start">
            <input type="time" value={form.workStartTime ?? '09:00'}
              onChange={(e) => update('workStartTime', e.target.value)}
              className="input-ai-personal-assistant text-sm" />
          </Field>
          <Field label="Work End">
            <input type="time" value={form.workEndTime ?? '18:00'}
              onChange={(e) => update('workEndTime', e.target.value)}
              className="input-ai-personal-assistant text-sm" />
          </Field>
        </div>
      </Section>
    </div>
  )
}
