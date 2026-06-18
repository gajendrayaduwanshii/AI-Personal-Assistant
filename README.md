# AI Personal Assistant Chrome Extension

> Your intelligent AI-powered personal assistant. Built with React + TypeScript + Framer Motion.

## Features

- **AI Chat** — Natural language with Claude/OpenAI/Gemini
- **Voice Assistant** — Speak to AI Personal Assistant, hear responses (Web Speech API)
- **Smart Wellness** — Tracks active/idle state, reminds you to break, walk, hydrate
- **Focus Mode** — Pomodoro sessions (25/45/60/90 min) with notifications
- **Browser Activity** — Tracks productive vs. distraction time, productivity score
- **Todo Manager** — Create, complete, delete tasks with AI
- **Notes** — Save, search notes with AI-powered titles
- **Reminders** — One-time & recurring reminders via Chrome Notifications
- **Daily Summary** — AI-generated insights about your day
- **Floating Widget** — Arc Reactor avatar on every page, wellness alerts
- **Multilingual** — English, Hindi, Hinglish

## Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
# Edit .env and add your API keys
```

### 3. Build the extension
```bash
npm run build
```

### 4. Load in Chrome
1. Open `chrome://extensions/`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked**
4. Select the `dist/` folder

### 5. Configure AI Personal Assistant
- Click the AI Personal Assistant icon in toolbar
- Click **Open Full Dashboard**
- Go to **Settings** tab
- Add your API key (Claude/OpenAI/Gemini)
- Add OpenWeatherMap API key for weather
- Set your name and city

## API Keys

| Service | Free | URL |
|---------|------|-----|
| Claude (Anthropic) | $5 free credit | console.anthropic.com |
| OpenAI | Pay-as-you-go | platform.openai.com |
| Google Gemini | Free tier | aistudio.google.com |
| OpenWeatherMap | Free 60/min | openweathermap.org/api |

## Architecture

```
ai-personal-assistant-extension/
├── src/
│   ├── background/           # Service Worker
│   │   ├── index.ts          # Main SW, event handlers
│   │   ├── agents/           # AI agents (master, weather, todo, etc.)
│   │   └── services/         # Storage, AI, notifications, idle detection
│   ├── content/              # Injected floating widget
│   ├── popup/                # Browser action popup
│   ├── sidepanel/            # Full dashboard (side panel)
│   ├── components/           # React UI components
│   │   ├── Cards/            # Dynamic UI cards (weather, todo, focus, etc.)
│   │   ├── Chat/             # Chat interface + voice
│   │   ├── Dashboard/        # Main layout + settings
│   │   └── FloatingAvatar/   # AI Personal Assistant avatar
│   ├── types/                # TypeScript types
│   └── utils/                # Helpers
```

## Wellness & Idle Detection

AI Personal Assistant uses Chrome's `idle` API to detect when you're active vs. away:

- **Active 90+ min** → Break reminder
- **Active 120+ min** → Walk recommendation  
- **Every 60 min** → Water reminder
- **Every 20 min** → Eye rest (20-20-20 rule)
- **Every 45 min** → Stretch reminder
- **Coming back after 5+ min** → Welcome back message

The floating widget shows a yellow dot when you've been active too long.

## Voice Commands

| Say | Action |
|-----|--------|
| "What's the weather in Pune?" | Weather card |
| "Create a task to finish the report" | Add todo |
| "Remind me to drink water in 30 minutes" | Set reminder |
| "Start 25 minute focus mode" | Pomodoro |
| "How productive was I today?" | Analytics card |
| "What did I do today?" | Daily summary |
| "Save a note about the meeting" | Create note |
| "How is my wellness?" | Wellness check |

## Development

```bash
npm run dev    # Watch mode
npm run build  # Production build
npm run type-check  # TypeScript check
```

## Tech Stack

- **React 18** + TypeScript
- **Tailwind CSS** with custom dark/glassmorphism theme
- **Framer Motion** for animations
- **Vite** for bundling
- **Chrome Extension Manifest V3**
- **Web Speech API** (voice)
- **Claude / OpenAI / Gemini** (AI)
- **OpenWeatherMap** (weather)
# AI-Personal-Assistant
