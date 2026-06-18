# AI Personal Assistant Chrome Extension - Project Documentation

## Overview

AI Personal Assistant is a Chrome Extension built with React, TypeScript, Vite, and Manifest V3. It provides an AI-powered personal assistant through:

- A floating page widget injected by the content script
- A Chrome toolbar popup
- A full side-panel dashboard
- Background agents for chat, tasks, reminders, focus, activity, wellness, notes, weather, and summaries
- Voice input and speech output with Hindi/Hinglish-friendly defaults

The current floating widget uses a layered HTML/CSS 3D-style robot avatar. It does not use Three.js, React Three Fiber, GLB models, or canvas.

## Tech Stack

- React 18
- TypeScript
- Vite
- Tailwind CSS
- Framer Motion
- Lucide React icons
- Chrome Extension Manifest V3
- Chrome APIs: storage, tabs, history, notifications, alarms, sidePanel, offscreen, idle, scripting
- Web Speech API for speech recognition and text-to-speech
- AI providers: Ollama, Claude, OpenAI, Gemini
- OpenWeatherMap for weather

## Main Features

- AI chat assistant with multi-provider support
- Hindi and Hinglish voice interaction
- Floating assistant widget on web pages
- Glossy CSS-only robot avatar with listening, speaking, and thinking animations
- Todo management
- Notes
- Reminders
- Focus mode
- Wellness reminders
- Activity tracking and productivity summaries
- Weather lookup
- Daily summary generation
- Popup and side-panel dashboard

## Project Structure

```text
src/
  background/
    index.ts                         Background service worker entry
    agents/                          Domain agents for assistant tasks
      masterAgent.ts                 Intent routing and general chat
      weatherAgent.ts                Weather answers
      todoAgent.ts                   Todo actions
      reminderAgent.ts               Reminder actions
      notesAgent.ts                  Notes actions
      focusAgent.ts                  Focus session actions
      wellnessAgent.ts               Wellness checks/reminders
      activityAgent.ts               Activity analytics
      summaryAgent.ts                Daily summaries
    services/
      aiService.ts                   AI provider calls
      storageService.ts              Chrome storage wrapper and defaults
      notificationService.ts         Chrome notifications and offscreen speech
      activityTracker.ts             Browser activity tracking
      idleDetector.ts                Chrome idle state detection

  content/
    index.ts                         Self-contained floating widget content script
    FloatingWidget.tsx               Older React widget component

  popup/
    index.tsx                        Popup React entry
    Popup.tsx                        Popup UI

  sidepanel/
    index.tsx                        Side panel React entry

  components/
    Chat/                            Chat UI and voice button
    Cards/                           Dashboard cards
    Dashboard/                       Main dashboard and settings
    FloatingAvatar/                  React avatar component used in app UI

  offscreen/
    index.tsx                        Offscreen document for speech/audio support

  styles/
    globals.css                      Global Tailwind/custom styles

  types/
    index.ts                         Shared TypeScript types

  utils/
    chromeMessaging.ts               Chrome messaging helper
```

## Extension Entrypoints

The extension has multiple entrypoints configured in `vite.config.ts`:

- `src/background/index.ts` -> `dist/background.js`
- `src/content/index.ts` -> `dist/content.js`
- `src/popup/index.html` -> `dist/popup.html`
- `src/sidepanel/index.html` -> `dist/sidepanel.html`
- `src/offscreen/index.html` -> `dist/offscreen.html`

## Manifest Behavior

The root `manifest.json` is configured to load built files from `dist/...`.

This allows Chrome to load the project root folder directly during development:

```text
AI Personal Assistant/
```

The build script generates `dist/manifest.json` with normalized paths so the `dist` folder can also be loaded directly:

```text
AI Personal Assistant/dist/
```

Recommended Chrome loading path:

```text
dist/
```

Root loading is also supported to avoid the common error:

```text
Could not load background script ''
Could not load manifest
```

## Setup

Install dependencies:

```bash
npm install
```

Build the extension:

```bash
npm run build
```

Load in Chrome:

1. Open `chrome://extensions`
2. Enable Developer mode
3. Click `Load unpacked`
4. Select the `dist` folder
5. If needed, the project root folder can also be selected

Development watch mode:

```bash
npm run dev
```

After code changes, reload the extension from `chrome://extensions` and refresh the web page where the content widget is injected.

## Scripts

```text
npm run dev         Builds in watch mode
npm run build       Production extension build
npm run preview     Vite preview
npm run type-check  TypeScript check
npm run lint        ESLint over src
```

Note: `npm run type-check` currently reports a project-reference configuration issue:

```text
tsconfig.node.json may not disable emit
```

This is a TypeScript config issue, not an avatar or voice runtime issue.

## AI Provider Flow

`MasterAgent` receives user messages from the background service worker and routes them by detected intent.

General flow:

```text
Content/Popup/Sidepanel UI
  -> chrome.runtime.sendMessage
  -> background/index.ts
  -> MasterAgent
  -> AIService or domain agent
  -> response returned to UI
```

Supported providers:

- Ollama, default local provider
- Claude
- OpenAI
- Gemini

Default local model:

```text
qwen2.5:1.5b
```

Default Ollama URL:

```text
http://localhost:11434
```

If Ollama blocks the extension origin, start Ollama with:

```bash
OLLAMA_ORIGINS="chrome-extension://*" ollama serve
```

## Voice System

Voice input uses the browser Web Speech Recognition API.

Current behavior:

- Floating widget mic recognition defaults to `hi-IN`
- Side-panel chat voice button also uses `hi-IN`
- Text-to-speech prefers Hindi/Hinglish-friendly voices when the reply contains Hindi or Roman Hinglish
- Hindi voices prefer Google Hindi or Microsoft Hindi voices when available
- Speech rate and pitch are tuned for more natural Hindi output

Important files:

- `src/content/index.ts`
- `src/components/Chat/ChatInterface.tsx`
- `src/components/Chat/VoiceButton.tsx`
- `src/background/services/storageService.ts`

Default voice settings:

```text
language: hinglish/hi-friendly migration
voiceLanguage: hi-IN
voiceRate: 0.86
voicePitch: 0.92
```

## Floating Widget

The main injected floating widget lives in:

```text
src/content/index.ts
```

It is intentionally self-contained so `dist/content.js` can run without external imports.

Widget includes:

- Floating robot avatar
- Chat panel
- Quick actions
- Mic button
- Toast notifications
- Activity/wellness status
- Clock

Robot avatar classes:

```text
.jv-btn
.jv-ring
.jv-person
.jv-head
.jv-face
.jv-eye
.jv-arm
.jv-torso
.jv-core
```

Robot states:

```text
data-st="idle"
data-st="listening"
data-st="thinking"
data-st="speaking"
data-st="warn"
```

## Storage

Chrome local storage is wrapped by:

```text
src/background/services/storageService.ts
```

Stored data includes:

- Settings
- Todos
- Notes
- Reminders
- Activity data
- Daily activity
- Focus sessions
- Wellness data
- Conversation history
- Daily summaries
- Current focus session

## Notifications And Offscreen Document

Notifications are handled in:

```text
src/background/services/notificationService.ts
```

The offscreen document is used for notification speech/audio support.

When the extension is loaded from root, paths are resolved with a `dist/` prefix. When loaded from `dist`, paths are resolved normally.

## Build Output

After `npm run build`, the important output files are:

```text
dist/manifest.json
dist/background.js
dist/content.js
dist/popup.html
dist/popup/popup.js
dist/sidepanel.html
dist/sidepanel/sidepanel.js
dist/offscreen.html
dist/offscreen/offscreen.js
dist/icons/
dist/assets/
dist/chunks/
```

## Common Troubleshooting

### Extension fails to load

Run:

```bash
npm run build
```

Then load:

```text
dist/
```

If loading the root folder, make sure the latest root `manifest.json` points to `dist/...`.

### Floating widget not updated

1. Run `npm run build`
2. Reload extension in `chrome://extensions`
3. Refresh the web page

### Mic does not work

Check:

- Chrome microphone permission
- Site microphone permission
- Browser supports Web Speech Recognition
- Extension was reloaded after build

### Hindi voice sounds bad

The browser controls available voices. Install/use a browser or OS voice that includes Hindi, such as Google Hindi or Microsoft Hindi voices. The project now prefers those voices when present.

### Ollama connection fails

Make sure Ollama is running:

```bash
ollama serve
```

If Chrome extension origin is blocked:

```bash
OLLAMA_ORIGINS="chrome-extension://*" ollama serve
```

## Development Notes

- Use `rg` for fast code search.
- Keep `src/content/index.ts` self-contained.
- Do not add Three.js, React Three Fiber, canvas, or GLB for the floating avatar.
- Run `npm run build` after extension changes.
- Reload the extension before testing changes in Chrome.
- Avoid changing extension logic when only updating avatar UI.

