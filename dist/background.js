const KEYS = {
  SETTINGS: "ai_personal_assistant_settings",
  TODOS: "ai_personal_assistant_todos",
  NOTES: "ai_personal_assistant_notes",
  REMINDERS: "ai_personal_assistant_reminders",
  ACTIVITY: "ai_personal_assistant_activity",
  DAILY_ACTIVITY: "ai_personal_assistant_daily_activity",
  FOCUS_SESSIONS: "ai_personal_assistant_focus_sessions",
  WELLNESS: "ai_personal_assistant_wellness",
  CONVERSATION: "ai_personal_assistant_conversation",
  DAILY_SUMMARIES: "ai_personal_assistant_daily_summaries",
  CURRENT_FOCUS: "ai_personal_assistant_current_focus"
};
const DEFAULT_SETTINGS = {
  name: "User",
  city: "Pune",
  language: "en",
  aiProvider: "ollama",
  apiKey: "",
  model: "qwen2.5:1.5b",
  ollamaBaseUrl: "http://localhost:11434",
  weatherApiKey: "",
  voiceEnabled: true,
  alwaysListenEnabled: false,
  voiceLanguage: "en-US",
  voiceName: "",
  voiceRate: 0.86,
  voicePitch: 0.92,
  proactiveChatEnabled: true,
  proactiveChatInterval: 45,
  wellnessEnabled: true,
  activityTrackingEnabled: true,
  breakInterval: 90,
  waterReminderInterval: 60,
  workStartTime: "09:00",
  workEndTime: "18:00",
  focusNotifications: true,
  theme: "dark",
  extensionEnabled: true
};
async function get(key) {
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (result) => {
      resolve(result[key] ?? null);
    });
  });
}
async function set(key, value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: value }, resolve);
  });
}
const StorageService = {
  async getSettings() {
    const settings = await get(KEYS.SETTINGS);
    const merged = { ...DEFAULT_SETTINGS, ...settings };
    if (settings?.language === "hi" && settings.voiceLanguage === "hi-IN" && !settings.voiceName) {
      return {
        ...merged,
        language: "en",
        voiceLanguage: "en-US"
      };
    }
    return merged;
  },
  async saveSettings(settings) {
    const current = await this.getSettings();
    await set(KEYS.SETTINGS, { ...current, ...settings });
  },
  async getTodos() {
    return await get(KEYS.TODOS) ?? [];
  },
  async saveTodo(todo) {
    const todos = await this.getTodos();
    const idx = todos.findIndex((t) => t.id === todo.id);
    if (idx >= 0) todos[idx] = todo;
    else todos.unshift(todo);
    await set(KEYS.TODOS, todos);
  },
  async deleteTodo(id) {
    const todos = await this.getTodos();
    await set(KEYS.TODOS, todos.filter((t) => t.id !== id));
  },
  async updateTodo(id, updates) {
    const todos = await this.getTodos();
    const idx = todos.findIndex((t) => t.id === id);
    if (idx >= 0) {
      todos[idx] = { ...todos[idx], ...updates };
      await set(KEYS.TODOS, todos);
    }
  },
  async getNotes() {
    return await get(KEYS.NOTES) ?? [];
  },
  async saveNote(note) {
    const notes = await this.getNotes();
    const idx = notes.findIndex((n) => n.id === note.id);
    if (idx >= 0) notes[idx] = note;
    else notes.unshift(note);
    await set(KEYS.NOTES, notes);
  },
  async deleteNote(id) {
    const notes = await this.getNotes();
    await set(KEYS.NOTES, notes.filter((n) => n.id !== id));
  },
  async getReminders() {
    return await get(KEYS.REMINDERS) ?? [];
  },
  async saveReminder(reminder) {
    const reminders = await this.getReminders();
    const idx = reminders.findIndex((r) => r.id === reminder.id);
    if (idx >= 0) reminders[idx] = reminder;
    else reminders.unshift(reminder);
    await set(KEYS.REMINDERS, reminders);
  },
  async deleteReminder(id) {
    const reminders = await this.getReminders();
    await set(KEYS.REMINDERS, reminders.filter((r) => r.id !== id));
  },
  async getActivityData() {
    return await get(KEYS.ACTIVITY) ?? [];
  },
  async saveActivityData(data) {
    await set(KEYS.ACTIVITY, data);
  },
  async getDailyActivity(date) {
    const key = date ?? (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const all = await get(KEYS.DAILY_ACTIVITY) ?? {};
    return all[key] ?? null;
  },
  async saveDailyActivity(activity) {
    const all = await get(KEYS.DAILY_ACTIVITY) ?? {};
    all[activity.date] = activity;
    const keys = Object.keys(all).sort().slice(-30);
    const trimmed = {};
    keys.forEach((k) => {
      trimmed[k] = all[k];
    });
    await set(KEYS.DAILY_ACTIVITY, trimmed);
  },
  async getCurrentFocusSession() {
    return get(KEYS.CURRENT_FOCUS);
  },
  async saveCurrentFocusSession(session) {
    await set(KEYS.CURRENT_FOCUS, session);
  },
  async getFocusSessions() {
    return await get(KEYS.FOCUS_SESSIONS) ?? [];
  },
  async saveFocusSession(session) {
    const sessions = await this.getFocusSessions();
    sessions.unshift(session);
    await set(KEYS.FOCUS_SESSIONS, sessions.slice(0, 100));
  },
  async getWellnessData() {
    return await get(KEYS.WELLNESS) ?? {
      workStreak: 0,
      lastBreak: Date.now(),
      waterReminders: 0,
      stretchReminders: 0,
      eyeReminders: 0,
      workStartTime: Date.now()
    };
  },
  async saveWellnessData(data) {
    const current = await this.getWellnessData();
    await set(KEYS.WELLNESS, { ...current, ...data });
  },
  async getConversationHistory() {
    return get(KEYS.CONVERSATION);
  },
  async saveConversationHistory(history) {
    const trimmed = {
      ...history,
      messages: history.messages.slice(-50)
    };
    await set(KEYS.CONVERSATION, trimmed);
  },
  async getDailySummaries() {
    return await get(KEYS.DAILY_SUMMARIES) ?? [];
  },
  async saveDailySummary(summary) {
    const summaries = await this.getDailySummaries();
    const idx = summaries.findIndex((s) => s.date === summary.date);
    if (idx >= 0) summaries[idx] = summary;
    else summaries.unshift(summary);
    await set(KEYS.DAILY_SUMMARIES, summaries.slice(0, 30));
  }
};

const PRODUCTIVITY_SITES = {
  "github.com": { category: "productive", score: 95 },
  "gitlab.com": { category: "productive", score: 95 },
  "stackoverflow.com": { category: "productive", score: 90 },
  "docs.google.com": { category: "productive", score: 90 },
  "notion.so": { category: "productive", score: 88 },
  "linear.app": { category: "productive", score: 88 },
  "jira.atlassian.com": { category: "productive", score: 85 },
  "figma.com": { category: "productive", score: 85 },
  "vercel.com": { category: "productive", score: 85 },
  "claude.ai": { category: "productive", score: 90 },
  "chatgpt.com": { category: "productive", score: 85 },
  "openai.com": { category: "productive", score: 85 },
  "developer.mozilla.org": { category: "productive", score: 95 },
  "npmjs.com": { category: "productive", score: 88 },
  "mail.google.com": { category: "productive", score: 70 },
  "outlook.com": { category: "productive", score: 70 },
  "calendar.google.com": { category: "productive", score: 80 },
  "meet.google.com": { category: "productive", score: 75 },
  "zoom.us": { category: "productive", score: 75 },
  "slack.com": { category: "neutral", score: 60 },
  "discord.com": { category: "neutral", score: 50 },
  "google.com": { category: "neutral", score: 55 },
  "wikipedia.org": { category: "neutral", score: 65 },
  "medium.com": { category: "neutral", score: 65 },
  "reddit.com": { category: "distraction", score: 25 },
  "youtube.com": { category: "distraction", score: 20 },
  "twitter.com": { category: "distraction", score: 20 },
  "x.com": { category: "distraction", score: 20 },
  "facebook.com": { category: "distraction", score: 15 },
  "instagram.com": { category: "distraction", score: 15 },
  "tiktok.com": { category: "distraction", score: 10 },
  "netflix.com": { category: "distraction", score: 10 },
  "twitch.tv": { category: "distraction", score: 10 }
};
let currentActiveTab = null;
function extractDomain(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname.replace("www.", "");
  } catch {
    return url;
  }
}
function getSiteInfo(domain) {
  for (const [key, value] of Object.entries(PRODUCTIVITY_SITES)) {
    if (domain.includes(key) || key.includes(domain)) {
      return value;
    }
  }
  return { category: "neutral", score: 50 };
}
const ActivityTracker = {
  async onTabActivated(tabId) {
    await this.saveCurrentTab();
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.url && !tab.url.startsWith("chrome://") && !tab.url.startsWith("chrome-extension://")) {
        const domain = extractDomain(tab.url);
        currentActiveTab = {
          domain,
          title: tab.title || domain,
          url: tab.url,
          startTime: Date.now()
        };
      } else {
        currentActiveTab = null;
      }
    } catch {
      currentActiveTab = null;
    }
  },
  async onTabUpdated(tabId, url, title) {
    try {
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTab?.id !== tabId) return;
      await this.saveCurrentTab();
      if (url && !url.startsWith("chrome://")) {
        const domain = extractDomain(url);
        currentActiveTab = {
          domain,
          title: title || domain,
          url,
          startTime: Date.now()
        };
      }
    } catch {
    }
  },
  async saveCurrentTab() {
    if (!currentActiveTab) return;
    const timeSpent = Date.now() - currentActiveTab.startTime;
    if (timeSpent < 3e3) return;
    const { domain, title, url } = currentActiveTab;
    const siteInfo = getSiteInfo(domain);
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const existing = await StorageService.getActivityData();
    const todayData = existing.filter((a) => a.date === today);
    const siteRecord = todayData.find((a) => a.domain === domain);
    if (siteRecord) {
      siteRecord.timeSpent += timeSpent;
      siteRecord.visits += 1;
    } else {
      todayData.push({
        domain,
        title,
        url,
        timeSpent,
        category: siteInfo.category,
        productivityScore: siteInfo.score,
        date: today,
        visits: 1
      });
    }
    const otherDays = existing.filter((a) => a.date !== today);
    await StorageService.saveActivityData([...otherDays, ...todayData]);
    await this.updateDailyActivity(today);
  },
  async updateDailyActivity(date) {
    const activityData = await StorageService.getActivityData();
    const todayData = activityData.filter((a) => a.date === date);
    const totalTime = todayData.reduce((sum, a) => sum + a.timeSpent, 0);
    const productiveTime = todayData.filter((a) => a.category === "productive").reduce((sum, a) => sum + a.timeSpent, 0);
    const distractionTime = todayData.filter((a) => a.category === "distraction").reduce((sum, a) => sum + a.timeSpent, 0);
    const productivityScore = totalTime > 0 ? Math.round(
      todayData.reduce((sum, a) => sum + a.productivityScore * a.timeSpent, 0) / totalTime
    ) : 0;
    const topSites = todayData.sort((a, b) => b.timeSpent - a.timeSpent).slice(0, 10);
    const existing = await StorageService.getDailyActivity(date);
    const sessions = await StorageService.getFocusSessions();
    const todaySessions = sessions.filter((s) => {
      const sessionDate = new Date(s.startTime).toISOString().split("T")[0];
      return sessionDate === date;
    });
    await StorageService.saveDailyActivity({
      date,
      totalTime,
      productiveTime,
      distractionTime,
      productivityScore,
      topSites,
      focusSessions: todaySessions,
      breaksCount: existing?.breaksCount ?? 0,
      workDuration: totalTime
    });
  },
  async getTodayStats() {
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const daily = await StorageService.getDailyActivity(today);
    if (!daily) {
      return {
        totalTime: 0,
        productiveTime: 0,
        distractionTime: 0,
        productivityScore: 0,
        topSites: []
      };
    }
    return {
      totalTime: daily.totalTime,
      productiveTime: daily.productiveTime,
      distractionTime: daily.distractionTime,
      productivityScore: daily.productivityScore,
      topSites: daily.topSites
    };
  }
};

class AIService {
  settings;
  constructor(settings) {
    this.settings = settings;
  }
  async complete(messages, systemPrompt, maxTokens = 1024) {
    const provider = this.settings.aiProvider;
    switch (provider) {
      case "claude":
        return this.completeClaude(messages, systemPrompt, maxTokens);
      case "openai":
        return this.completeOpenAI(messages, systemPrompt, maxTokens);
      case "gemini":
        return this.completeGemini(messages, systemPrompt, maxTokens);
      case "ollama":
        return this.completeOllama(messages, systemPrompt, maxTokens);
      default:
        return this.completeOllama(messages, systemPrompt, maxTokens);
    }
  }
  // ─── Ollama (local) ────────────────────────────────────────────────────────
  async completeOllama(messages, systemPrompt, maxTokens = 1024) {
    const model = this.settings.model || "qwen2.5:1.5b";
    const baseUrl = this.settings.ollamaBaseUrl || "http://localhost:11434";
    const allMessages = [];
    if (systemPrompt) {
      allMessages.push({ role: "system", content: systemPrompt });
    }
    allMessages.push(...messages);
    let response;
    try {
      response = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          messages: allMessages.map((m) => ({ role: m.role, content: m.content })),
          stream: false,
          options: {
            num_predict: maxTokens,
            temperature: 0.7
          }
        })
      });
    } catch (err) {
      throw new Error(
        `Cannot connect to Ollama at ${baseUrl}. Make sure Ollama is running: "ollama serve"`
      );
    }
    if (!response.ok) {
      const text = await response.text();
      if (response.status === 403) {
        throw new Error(
          'Ollama blocked this Chrome extension origin. Restart Ollama with: OLLAMA_ORIGINS="chrome-extension://*" ollama serve'
        );
      }
      throw new Error(`Ollama error ${response.status}: ${text}`);
    }
    const data = await response.json();
    return {
      content: data.message?.content ?? data.response ?? "",
      usage: {
        inputTokens: data.prompt_eval_count ?? 0,
        outputTokens: data.eval_count ?? 0
      }
    };
  }
  async listOllamaModels(baseUrl = "http://localhost:11434") {
    try {
      const res = await fetch(`${baseUrl}/api/tags`);
      if (!res.ok) return [];
      const data = await res.json();
      return (data.models ?? []).map((m) => m.name);
    } catch {
      return [];
    }
  }
  // ─── Claude ───────────────────────────────────────────────────────────────
  async completeClaude(messages, systemPrompt, maxTokens = 1024) {
    const apiKey = this.settings.apiKey;
    if (!apiKey) throw new Error("Claude API key not configured. Please add your API key in settings.");
    const model = this.settings.model || "claude-sonnet-4-6";
    const body = {
      model,
      max_tokens: maxTokens,
      messages: messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role, content: m.content }))
    };
    if (systemPrompt) body.system = systemPrompt;
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify(body)
    });
    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Claude API error: ${response.status} - ${error}`);
    }
    const data = await response.json();
    return {
      content: data.content[0].text,
      usage: {
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0
      }
    };
  }
  // ─── OpenAI ───────────────────────────────────────────────────────────────
  async completeOpenAI(messages, systemPrompt, maxTokens = 1024) {
    const apiKey = this.settings.apiKey;
    if (!apiKey) throw new Error("OpenAI API key not configured.");
    const model = this.settings.model || "gpt-4o";
    const allMessages = systemPrompt ? [{ role: "system", content: systemPrompt }, ...messages] : messages;
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        messages: allMessages
      })
    });
    if (!response.ok) throw new Error(`OpenAI error: ${response.status}`);
    const data = await response.json();
    return {
      content: data.choices[0].message.content,
      usage: {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0
      }
    };
  }
  // ─── Gemini ───────────────────────────────────────────────────────────────
  async completeGemini(messages, systemPrompt, maxTokens = 1024) {
    const apiKey = this.settings.apiKey;
    if (!apiKey) throw new Error("Gemini API key not configured.");
    const model = this.settings.model || "gemini-1.5-pro";
    const contents = messages.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }]
    }));
    const body = {
      contents,
      generationConfig: { maxOutputTokens: maxTokens }
    };
    if (systemPrompt) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      }
    );
    if (!response.ok) throw new Error(`Gemini error: ${response.status}`);
    const data = await response.json();
    return {
      content: data.candidates[0].content.parts[0].text
    };
  }
  // ─── Intent Detection ─────────────────────────────────────────────────────
  async detectIntent(userMessage) {
    const isSmallModel = this.settings.aiProvider === "ollama" || this.settings.model?.includes("1.5b") || this.settings.model?.includes("0.5b") || this.settings.model?.includes("3b");
    if (isSmallModel) {
      return this.detectIntentRuleBased(userMessage);
    }
    const prompt = `Analyze this message for a personal AI assistant. Return ONLY valid JSON.

Message: "${userMessage}"

JSON format: {"intent":"<one of: weather|todo|reminder|note|focus|wellness|activity|summary|chat|settings>","confidence":<0-1>,"entities":{<key:value pairs>}}

Examples:
"weather in Pune" -> {"intent":"weather","confidence":0.98,"entities":{"city":"Pune"}}
"remind me in 30 min to drink water" -> {"intent":"reminder","confidence":0.97,"entities":{"title":"Drink water","delay":"30","unit":"minutes"}}
"add task finish report" -> {"intent":"todo","confidence":0.96,"entities":{"title":"Finish report"}}
"start 25 min focus" -> {"intent":"focus","confidence":0.98,"entities":{"duration":"25"}}
"how productive today" -> {"intent":"activity","confidence":0.95,"entities":{}}
"daily summary" -> {"intent":"summary","confidence":0.94,"entities":{}}
"save note meeting" -> {"intent":"note","confidence":0.96,"entities":{"title":"Meeting"}}

Return ONLY the JSON object:`;
    try {
      const response = await this.complete([{ role: "user", content: prompt }], void 0, 200);
      const raw = response.content.trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error("No JSON found");
      return JSON.parse(jsonMatch[0]);
    } catch {
      return this.detectIntentRuleBased(userMessage);
    }
  }
  // Rule-based intent detection — fast, no LLM call, works with any model
  detectIntentRuleBased(message) {
    const lower = message.toLowerCase();
    const entities = {};
    if (lower.match(/\b(weather|temperature|rain|sunny|cloudy|forecast|mausam|barish)\b/)) {
      const cityMatch = lower.match(/\b(?:in|at|for)\s+([a-z]+(?:\s+[a-z]+)?)/i);
      if (cityMatch) entities.city = cityMatch[1].trim();
      return { intent: "weather", confidence: 0.95, entities };
    }
    if (lower.match(/\b(remind|reminder|alert|याद|याद दिला)\b/)) {
      const minMatch = lower.match(/(\d+)\s*(?:minute|min|mins)/i);
      const hrMatch = lower.match(/(\d+)\s*(?:hour|hr|hrs)/i);
      if (minMatch) {
        entities.delay = minMatch[1];
        entities.unit = "minutes";
      }
      if (hrMatch) {
        entities.delay = hrMatch[1];
        entities.unit = "hours";
      }
      return { intent: "reminder", confidence: 0.93, entities };
    }
    if (lower.match(/\b(task|todo|add task|create task|kaam|काम|add|complete task|mark done)\b/)) {
      const titleMatch = lower.replace(/\b(add|create|new|make|task|todo|kaam)\b/gi, "").trim();
      if (titleMatch.length > 2) entities.title = titleMatch;
      return { intent: "todo", confidence: 0.92, entities };
    }
    if (lower.match(/\b(focus|pomodoro|deep work|concentrate|focus mode|dhyan)\b/)) {
      const durMatch = lower.match(/(\d+)\s*(?:minute|min|mins)/i);
      if (durMatch) entities.duration = durMatch[1];
      return { intent: "focus", confidence: 0.94, entities };
    }
    if (lower.match(/\b(wellness|health|break|rest|aram|pani|water|stretch|walk|exercise)\b/)) {
      return { intent: "wellness", confidence: 0.9, entities };
    }
    if (lower.match(/\b(productive|productivity|activity|site|browser|usage|kya kiya|aaj)\b/)) {
      return { intent: "activity", confidence: 0.91, entities };
    }
    if (lower.match(/\b(summary|summarize|today|aaj ka|report|din)\b/)) {
      return { intent: "summary", confidence: 0.89, entities };
    }
    if (lower.match(/\b(note|save|remember|jot|write|likho|याद)\b/)) {
      return { intent: "note", confidence: 0.9, entities };
    }
    if (lower.match(/\b(setting|config|change|update|api key|city|name)\b/)) {
      return { intent: "settings", confidence: 0.88, entities };
    }
    return { intent: "chat", confidence: 0.5, entities };
  }
}

class WeatherAgent {
  settings;
  constructor(settings) {
    this.settings = settings;
  }
  async execute(entities) {
    const city = entities.city || this.settings.city || "Pune";
    const isForecast = entities.forecast === "true" || entities.type === "forecast";
    try {
      const apiKey = this.settings.weatherApiKey;
      if (!apiKey) {
        return {
          success: true,
          message: this.getMockWeatherMessage(city),
          cardType: "weather",
          cardData: this.getMockWeatherData(city),
          agentUsed: "weather"
        };
      }
      const weatherData = await this.fetchWeather(city, apiKey, isForecast);
      return {
        success: true,
        message: this.formatWeatherMessage(weatherData),
        cardType: "weather",
        cardData: weatherData,
        agentUsed: "weather"
      };
    } catch (error) {
      return {
        success: false,
        message: `I couldn't fetch the weather for ${city}. Please check your weather API key in settings.`,
        agentUsed: "weather",
        error: String(error)
      };
    }
  }
  async fetchWeather(city, apiKey, includeForecast) {
    const currentUrl = `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric`;
    const currentRes = await fetch(currentUrl);
    if (!currentRes.ok) throw new Error(`Weather API error: ${currentRes.status}`);
    const current = await currentRes.json();
    const weatherData = {
      city: current.name,
      country: current.sys.country,
      temperature: Math.round(current.main.temp),
      feelsLike: Math.round(current.main.feels_like),
      humidity: current.main.humidity,
      description: current.weather[0].description,
      icon: current.weather[0].icon,
      windSpeed: current.wind.speed,
      pressure: current.main.pressure,
      visibility: current.visibility / 1e3
    };
    if (includeForecast) {
      const forecastUrl = `https://api.openweathermap.org/data/2.5/forecast?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric&cnt=40`;
      const forecastRes = await fetch(forecastUrl);
      if (forecastRes.ok) {
        const forecastData = await forecastRes.json();
        weatherData.forecast = this.processForecast(forecastData.list);
      }
    }
    return weatherData;
  }
  processForecast(list) {
    const dailyMap = /* @__PURE__ */ new Map();
    list.forEach((item) => {
      const date = new Date(item.dt * 1e3);
      const dateStr = date.toISOString().split("T")[0];
      const main = item.main;
      const weather = item.weather[0];
      if (!dailyMap.has(dateStr)) {
        dailyMap.set(dateStr, { temps: [], descriptions: [], icons: [] });
      }
      const dayData = dailyMap.get(dateStr);
      dayData.temps.push(main.temp);
      dayData.descriptions.push(weather.description);
      dayData.icons.push(weather.icon);
    });
    return Array.from(dailyMap.entries()).slice(0, 5).map(([date, data]) => ({
      date,
      day: new Date(date).toLocaleDateString("en-US", { weekday: "long" }),
      minTemp: Math.round(Math.min(...data.temps)),
      maxTemp: Math.round(Math.max(...data.temps)),
      description: data.descriptions[Math.floor(data.descriptions.length / 2)],
      icon: data.icons[Math.floor(data.icons.length / 2)]
    }));
  }
  formatWeatherMessage(data) {
    const timeOfDay = this.getTimeOfDay();
    return `${timeOfDay}! The weather in ${data.city}, ${data.country} is currently ${data.description} with a temperature of ${data.temperature}°C (feels like ${data.feelsLike}°C). Humidity is ${data.humidity}% and wind speed is ${data.windSpeed} m/s.`;
  }
  getTimeOfDay() {
    const hour = (/* @__PURE__ */ new Date()).getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  }
  getMockWeatherMessage(city) {
    return `The weather in ${city} today is partly cloudy with a temperature of 28°C. Humidity is 65% with a gentle breeze. Configure your Weather API key in settings for real-time data.`;
  }
  getMockWeatherData(city) {
    return {
      city,
      country: "IN",
      temperature: 28,
      feelsLike: 30,
      humidity: 65,
      description: "partly cloudy",
      icon: "02d",
      windSpeed: 3.5,
      pressure: 1013,
      visibility: 10,
      forecast: [
        { date: (/* @__PURE__ */ new Date()).toISOString().split("T")[0], day: "Today", minTemp: 22, maxTemp: 32, description: "partly cloudy", icon: "02d" },
        { date: new Date(Date.now() + 864e5).toISOString().split("T")[0], day: "Tomorrow", minTemp: 21, maxTemp: 30, description: "light rain", icon: "10d" },
        { date: new Date(Date.now() + 1728e5).toISOString().split("T")[0], day: "Wednesday", minTemp: 23, maxTemp: 31, description: "clear sky", icon: "01d" }
      ]
    };
  }
}

class TodoAgent {
  ai;
  settings;
  constructor(ai, settings) {
    this.ai = ai;
    this.settings = settings;
  }
  async execute(action, userMessage, entities) {
    const subAction = this.detectSubAction(userMessage, entities);
    switch (subAction) {
      case "create":
        return this.createTodo(userMessage, entities);
      case "complete":
        return this.completeTodo(userMessage, entities);
      case "delete":
        return this.deleteTodo(userMessage, entities);
      case "list":
        return this.listTodos();
      default:
        return this.listTodos();
    }
  }
  detectSubAction(message, entities) {
    const lower = message.toLowerCase();
    if (entities.action) return entities.action;
    if (lower.match(/\b(create|add|new|make|set)\b/)) return "create";
    if (lower.match(/\b(complete|done|finish|check|mark)\b/)) return "complete";
    if (lower.match(/\b(delete|remove|cancel)\b/)) return "delete";
    if (lower.match(/\b(show|list|view|get|what)\b/)) return "list";
    return "list";
  }
  async createTodo(userMessage, entities) {
    let title = entities.title || entities.task;
    if (!title) {
      const response = await this.ai.complete(
        [{ role: "user", content: userMessage }],
        "Extract the task title from the user message. Return ONLY the task title, nothing else. Keep it concise (max 60 chars).",
        128
      );
      title = response.content.trim().replace(/^["']|["']$/g, "");
    }
    if (!title) {
      return { success: false, message: "I couldn't determine the task title. Please try again.", agentUsed: "todo" };
    }
    const todo = {
      id: `todo_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      text: title,
      completed: false,
      priority: entities.priority || "medium",
      dueDate: entities.dueDate,
      createdAt: Date.now(),
      tags: entities.tags ? entities.tags.split(",") : []
    };
    await StorageService.saveTodo(todo);
    const todos = await StorageService.getTodos();
    const pending = todos.filter((t) => !t.completed).length;
    return {
      success: true,
      message: `Task "${title}" has been added to your list. You now have ${pending} pending task${pending !== 1 ? "s" : ""}.`,
      cardType: "todo",
      cardData: { todos: todos.slice(0, 10), newTodoId: todo.id },
      agentUsed: "todo"
    };
  }
  async completeTodo(userMessage, entities) {
    const todos = await StorageService.getTodos();
    const searchTerm = entities.title || entities.task;
    let todo;
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      todo = todos.find((t) => t.text.toLowerCase().includes(lower) && !t.completed);
    } else {
      const response = await this.ai.complete(
        [{ role: "user", content: `Which task from this list does the user want to complete?
Tasks: ${todos.filter((t) => !t.completed).map((t) => t.text).join(", ")}
User said: "${userMessage}"
Return the exact task text or "none".` }],
        void 0,
        128
      );
      const match = response.content.trim();
      if (match !== "none") {
        todo = todos.find((t) => t.text.toLowerCase().includes(match.toLowerCase()));
      }
    }
    if (!todo) {
      const pending = todos.filter((t) => !t.completed);
      return {
        success: true,
        message: "I couldn't find that specific task. Here are your pending tasks:",
        cardType: "todo",
        cardData: { todos: pending.slice(0, 10) },
        agentUsed: "todo"
      };
    }
    await StorageService.updateTodo(todo.id, { completed: true, completedAt: Date.now() });
    const updated = await StorageService.getTodos();
    const remaining = updated.filter((t) => !t.completed).length;
    return {
      success: true,
      message: `Excellent! "${todo.text}" has been marked as complete. You have ${remaining} task${remaining !== 1 ? "s" : ""} remaining.`,
      cardType: "todo",
      cardData: { todos: updated.slice(0, 10) },
      agentUsed: "todo"
    };
  }
  async deleteTodo(userMessage, entities) {
    const todos = await StorageService.getTodos();
    const searchTerm = entities.title || entities.task;
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      const todo = todos.find((t) => t.text.toLowerCase().includes(lower));
      if (todo) {
        await StorageService.deleteTodo(todo.id);
        const updated = await StorageService.getTodos();
        return {
          success: true,
          message: `"${todo.text}" has been removed from your task list.`,
          cardType: "todo",
          cardData: { todos: updated.slice(0, 10) },
          agentUsed: "todo"
        };
      }
    }
    return {
      success: false,
      message: "I couldn't find that task to delete. Please specify the task name.",
      agentUsed: "todo"
    };
  }
  async listTodos() {
    const todos = await StorageService.getTodos();
    const pending = todos.filter((t) => !t.completed);
    const completed = todos.filter((t) => t.completed).slice(0, 5);
    if (todos.length === 0) {
      return {
        success: true,
        message: "Your task list is empty. Tell me to create a task and I'll add it for you!",
        cardType: "todo",
        cardData: { todos: [] },
        agentUsed: "todo"
      };
    }
    const completionRate = todos.length > 0 ? Math.round(todos.filter((t) => t.completed).length / todos.length * 100) : 0;
    return {
      success: true,
      message: `You have ${pending.length} pending task${pending.length !== 1 ? "s" : ""} and ${completed.length} completed today. Completion rate: ${completionRate}%.`,
      cardType: "todo",
      cardData: { todos: [...pending, ...completed].slice(0, 15) },
      agentUsed: "todo"
    };
  }
}

const extensionAssetPrefix = self.location.pathname.startsWith("/dist/") ? "dist/" : "";
const NotificationService = {
  async show(id, options) {
    return new Promise((resolve) => {
      chrome.notifications.create(id || void 0, {
        type: options.type || "basic",
        iconUrl: options.iconUrl || chrome.runtime.getURL(`${extensionAssetPrefix}icons/icon128.png`),
        title: options.title,
        message: options.message,
        buttons: options.buttons,
        priority: options.priority ?? 1,
        requireInteraction: options.requireInteraction ?? false
      }, (notificationId) => {
        if (options.speak !== false) {
          speakNotification(notificationId, options).catch(() => {
          });
        }
        resolve(notificationId);
      });
    });
  },
  async showWellness(type) {
    const messages = {
      water: {
        title: "💧 Hydration Reminder",
        message: "Time to drink a glass of water! Stay hydrated for better focus."
      },
      break: {
        title: "☕ Break Time",
        message: "You've been working continuously. Take a 5-minute break to recharge."
      },
      stretch: {
        title: "🧘 Stretch Reminder",
        message: "Stand up and stretch for 2 minutes. Your body will thank you!"
      },
      eye: {
        title: "👁️ Eye Rest Reminder",
        message: "Look at something 20 feet away for 20 seconds. 20-20-20 rule!"
      }
    };
    const msg = messages[type];
    await this.show(`wellness_${type}_${Date.now()}`, {
      title: msg.title,
      message: msg.message,
      requireInteraction: false
    });
  },
  async showReminder(title, message) {
    await this.show(`reminder_${Date.now()}`, {
      title: `⏰ ${title}`,
      message,
      requireInteraction: true
    });
  },
  async showFocusSession(type, duration) {
    const messages = {
      start: {
        title: "🎯 Focus Mode Active",
        message: `Focus session started for ${duration} minutes. Stay in the zone!`
      },
      end: {
        title: "✅ Focus Session Complete",
        message: `Great work! You've completed your ${duration}-minute focus session.`
      },
      break: {
        title: "⏸️ Break Time",
        message: "Pomodoro break! Rest for 5 minutes before the next session."
      }
    };
    const msg = messages[type];
    await this.show(`focus_${type}_${Date.now()}`, {
      title: msg.title,
      message: msg.message
    });
  },
  async showDailySummary(score) {
    await this.show(`summary_${Date.now()}`, {
      title: "📊 Daily Summary Ready",
      message: `Your productivity score today: ${score}%. Tap to view your full report.`
    });
  },
  clear(id) {
    chrome.notifications.clear(id);
  }
};
async function speakNotification(notificationId, options) {
  await ensureOffscreenDocument();
  await chrome.runtime.sendMessage({
    type: "SPEAK_NOTIFICATION",
    payload: {
      notificationId,
      title: options.title,
      message: options.message
    }
  });
}
async function ensureOffscreenDocument() {
  const offscreenDocumentPath = `${extensionAssetPrefix}offscreen.html`;
  const offscreenUrl = chrome.runtime.getURL(offscreenDocumentPath);
  const runtimeWithContexts = chrome.runtime;
  const chromeWithOffscreen = chrome;
  const existing = await runtimeWithContexts.getContexts?.({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [offscreenUrl]
  });
  if (existing?.length) return;
  await chromeWithOffscreen.offscreen?.createDocument({
    url: offscreenDocumentPath,
    reasons: ["AUDIO_PLAYBACK"],
    justification: "Read AI Personal Assistant reminders and wellness notifications aloud."
  });
}

class ReminderAgent {
  ai;
  settings;
  constructor(ai, settings) {
    this.ai = ai;
    this.settings = settings;
  }
  async execute(userMessage, entities) {
    const subAction = this.detectSubAction(userMessage);
    switch (subAction) {
      case "create":
        return this.createReminder(userMessage, entities);
      case "list":
        return this.listReminders();
      case "delete":
        return this.deleteReminder(userMessage, entities);
      default:
        return this.createReminder(userMessage, entities);
    }
  }
  detectSubAction(message) {
    const lower = message.toLowerCase();
    if (lower.match(/\b(show|list|view|what)\b/)) return "list";
    if (lower.match(/\b(delete|remove|cancel)\b/)) return "delete";
    return "create";
  }
  async createReminder(userMessage, entities) {
    const parsed = await this.parseReminderFromMessage(userMessage, entities);
    if (!parsed) {
      return {
        success: false,
        message: "I couldn't understand the reminder. Try: 'Remind me to drink water in 30 minutes' or 'Remind me every day at 9 AM'.",
        agentUsed: "reminder"
      };
    }
    const reminder = {
      id: `reminder_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title: parsed.title,
      message: parsed.message,
      time: parsed.time,
      recurring: parsed.recurring,
      recurringPattern: parsed.recurringPattern,
      recurringInterval: parsed.recurringInterval,
      active: true,
      createdAt: Date.now()
    };
    await StorageService.saveReminder(reminder);
    await this.scheduleAlarm(reminder);
    const timeStr = this.formatTimeUntil(reminder.time);
    return {
      success: true,
      message: `Got it! I'll remind you to "${reminder.title}" ${timeStr}.${reminder.recurring ? " This reminder will repeat." : ""}`,
      cardType: "reminder",
      cardData: { reminder, upcomingReminders: await this.getUpcomingReminders() },
      agentUsed: "reminder"
    };
  }
  async parseReminderFromMessage(message, entities) {
    const now = Date.now();
    const title = entities.title || await this.extractTitle(message);
    let time = now;
    let recurring = false;
    let recurringPattern;
    let recurringInterval;
    if (entities.delay && entities.unit) {
      const delay = parseInt(entities.delay);
      const unit = entities.unit.toLowerCase();
      if (unit.includes("minute") || unit === "min") time = now + delay * 60 * 1e3;
      else if (unit.includes("hour") || unit === "hr") time = now + delay * 60 * 60 * 1e3;
      else if (unit.includes("day")) time = now + delay * 24 * 60 * 60 * 1e3;
    } else {
      const parsed = this.parseTimeFromText(message);
      time = parsed.time;
      recurring = parsed.recurring;
      recurringPattern = parsed.recurringPattern;
      recurringInterval = parsed.recurringInterval;
    }
    if (!title) return null;
    return { title, message: title, time, recurring, recurringPattern, recurringInterval };
  }
  async extractTitle(message) {
    const response = await this.ai.complete(
      [{ role: "user", content: message }],
      'Extract the reminder title/action from the message. Return ONLY the action (e.g., "Drink water", "Take medicine", "Call mom"). Max 50 chars.',
      100
    );
    return response.content.trim().replace(/^["']|["']$/g, "");
  }
  parseTimeFromText(message) {
    const now = Date.now();
    const lower = message.toLowerCase();
    const minuteMatch = lower.match(/(\d+)\s*(?:minute|min|mins)/i);
    if (minuteMatch) return { time: now + parseInt(minuteMatch[1]) * 60 * 1e3, recurring: false };
    const hourMatch = lower.match(/(\d+)\s*(?:hour|hr|hrs)/i);
    if (hourMatch) return { time: now + parseInt(hourMatch[1]) * 60 * 60 * 1e3, recurring: false };
    if (lower.match(/\bevery\s+day\b|\bdaily\b/)) {
      const timeMatch = lower.match(/(\d{1,2}):?(\d{2})?\s*(am|pm)/i);
      let scheduledTime = now + 24 * 60 * 60 * 1e3;
      if (timeMatch) scheduledTime = this.parseClockTime(timeMatch[1], timeMatch[2] || "00", timeMatch[3]);
      return { time: scheduledTime, recurring: true, recurringPattern: "daily", recurringInterval: 24 * 60 * 60 * 1e3 };
    }
    if (lower.match(/\bevery\s+hour\b|\bhourly\b/)) {
      return { time: now + 60 * 60 * 1e3, recurring: true, recurringPattern: "hourly", recurringInterval: 60 * 60 * 1e3 };
    }
    if (lower.match(/\btomorrow\b/)) return { time: now + 24 * 60 * 60 * 1e3, recurring: false };
    if (lower.match(/\bin\s+30\b/)) return { time: now + 30 * 60 * 1e3, recurring: false };
    if (lower.match(/\bin\s+45\b/)) return { time: now + 45 * 60 * 1e3, recurring: false };
    if (lower.match(/\bin\s+1\s+hour\b/)) return { time: now + 60 * 60 * 1e3, recurring: false };
    return { time: now + 30 * 60 * 1e3, recurring: false };
  }
  parseClockTime(hour, minute, period) {
    let h = parseInt(hour);
    const m = parseInt(minute);
    if (period.toLowerCase() === "pm" && h !== 12) h += 12;
    if (period.toLowerCase() === "am" && h === 12) h = 0;
    const now = /* @__PURE__ */ new Date();
    const scheduled = new Date(now);
    scheduled.setHours(h, m, 0, 0);
    if (scheduled.getTime() <= now.getTime()) {
      scheduled.setDate(scheduled.getDate() + 1);
    }
    return scheduled.getTime();
  }
  async scheduleAlarm(reminder) {
    const delayInMinutes = (reminder.time - Date.now()) / 6e4;
    if (reminder.recurring && reminder.recurringInterval) {
      chrome.alarms.create(`reminder_${reminder.id}`, {
        when: reminder.time,
        periodInMinutes: reminder.recurringInterval / 6e4
      });
    } else {
      chrome.alarms.create(`reminder_${reminder.id}`, {
        when: reminder.time
      });
    }
    console.log(`Alarm scheduled for reminder ${reminder.id} in ${delayInMinutes.toFixed(1)} minutes`);
  }
  formatTimeUntil(time) {
    const diff = time - Date.now();
    const minutes = Math.round(diff / 6e4);
    const hours = Math.floor(minutes / 60);
    if (minutes < 1) return "shortly";
    if (minutes < 60) return `in ${minutes} minute${minutes !== 1 ? "s" : ""}`;
    if (hours < 24) return `in ${hours} hour${hours !== 1 ? "s" : ""} and ${minutes % 60} minute${minutes % 60 !== 1 ? "s" : ""}`;
    const date = new Date(time);
    return `on ${date.toLocaleDateString("en-US", { weekday: "long", hour: "2-digit", minute: "2-digit" })}`;
  }
  async listReminders() {
    const reminders = await StorageService.getReminders();
    const active = reminders.filter((r) => r.active && r.time > Date.now());
    if (active.length === 0) {
      return {
        success: true,
        message: "You don't have any active reminders. Would you like to set one?",
        cardType: "reminder",
        cardData: { upcomingReminders: [] },
        agentUsed: "reminder"
      };
    }
    return {
      success: true,
      message: `You have ${active.length} active reminder${active.length !== 1 ? "s" : ""}.`,
      cardType: "reminder",
      cardData: { upcomingReminders: active.sort((a, b) => a.time - b.time) },
      agentUsed: "reminder"
    };
  }
  async deleteReminder(userMessage, entities) {
    const reminders = await StorageService.getReminders();
    const searchTerm = entities.title;
    if (searchTerm) {
      const reminder = reminders.find(
        (r) => r.title.toLowerCase().includes(searchTerm.toLowerCase())
      );
      if (reminder) {
        chrome.alarms.clear(`reminder_${reminder.id}`);
        await StorageService.deleteReminder(reminder.id);
        return {
          success: true,
          message: `Reminder "${reminder.title}" has been cancelled.`,
          agentUsed: "reminder"
        };
      }
    }
    return { success: false, message: "Couldn't find that reminder.", agentUsed: "reminder" };
  }
  async getUpcomingReminders() {
    const reminders = await StorageService.getReminders();
    return reminders.filter((r) => r.active && r.time > Date.now()).sort((a, b) => a.time - b.time).slice(0, 5);
  }
  async handleAlarmFired(alarmName) {
    if (!alarmName.startsWith("reminder_")) return;
    const reminderId = alarmName.replace("reminder_", "");
    const reminders = await StorageService.getReminders();
    const reminder = reminders.find((r) => r.id === reminderId);
    if (!reminder) return;
    await NotificationService.showReminder(reminder.title, reminder.message);
    if (!reminder.recurring) {
      await StorageService.deleteReminder(reminder.id);
    } else {
      await StorageService.saveReminder({ ...reminder, lastTriggered: Date.now() });
    }
  }
}

class NotesAgent {
  ai;
  settings;
  constructor(ai, settings) {
    this.ai = ai;
    this.settings = settings;
  }
  async execute(userMessage, entities) {
    const subAction = this.detectSubAction(userMessage);
    switch (subAction) {
      case "create":
        return this.createNote(userMessage, entities);
      case "search":
        return this.searchNotes(userMessage, entities);
      case "delete":
        return this.deleteNote(userMessage, entities);
      case "list":
        return this.listNotes();
      default:
        return this.listNotes();
    }
  }
  detectSubAction(message) {
    const lower = message.toLowerCase();
    if (lower.match(/\b(create|save|add|write|note down|remember|jot)\b/)) return "create";
    if (lower.match(/\b(search|find|look for)\b/)) return "search";
    if (lower.match(/\b(delete|remove|discard)\b/)) return "delete";
    return "list";
  }
  async createNote(userMessage, entities) {
    let title = entities.title;
    let content = entities.content || userMessage;
    if (!title) {
      const response = await this.ai.complete(
        [{ role: "user", content: userMessage }],
        "Generate a short, descriptive title for this note (max 50 chars). Return ONLY the title, no punctuation at end.",
        80
      );
      title = response.content.trim().replace(/^["']|["']$/g, "");
    }
    const note = {
      id: `note_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      title,
      content,
      tags: entities.tags ? entities.tags.split(",").map((t) => t.trim()) : [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      pinned: false
    };
    await StorageService.saveNote(note);
    const notes = await StorageService.getNotes();
    return {
      success: true,
      message: `Note "${title}" has been saved. You have ${notes.length} note${notes.length !== 1 ? "s" : ""} in total.`,
      cardType: "notes",
      cardData: { notes: notes.slice(0, 10), newNoteId: note.id },
      agentUsed: "notes"
    };
  }
  async searchNotes(userMessage, entities) {
    const query = entities.query || userMessage;
    const notes = await StorageService.getNotes();
    const lower = query.toLowerCase();
    const results = notes.filter(
      (n) => n.title.toLowerCase().includes(lower) || n.content.toLowerCase().includes(lower) || n.tags.some((t) => t.toLowerCase().includes(lower))
    );
    if (results.length === 0) {
      return {
        success: true,
        message: `No notes found matching "${query}".`,
        cardType: "notes",
        cardData: { notes: [] },
        agentUsed: "notes"
      };
    }
    return {
      success: true,
      message: `Found ${results.length} note${results.length !== 1 ? "s" : ""} matching "${query}".`,
      cardType: "notes",
      cardData: { notes: results.slice(0, 10) },
      agentUsed: "notes"
    };
  }
  async deleteNote(userMessage, entities) {
    const notes = await StorageService.getNotes();
    const searchTerm = entities.title || entities.query;
    if (searchTerm) {
      const note = notes.find(
        (n) => n.title.toLowerCase().includes(searchTerm.toLowerCase())
      );
      if (note) {
        await StorageService.deleteNote(note.id);
        const updated = await StorageService.getNotes();
        return {
          success: true,
          message: `Note "${note.title}" has been deleted.`,
          cardType: "notes",
          cardData: { notes: updated.slice(0, 10) },
          agentUsed: "notes"
        };
      }
    }
    return { success: false, message: "Couldn't find that note to delete.", agentUsed: "notes" };
  }
  async listNotes() {
    const notes = await StorageService.getNotes();
    if (notes.length === 0) {
      return {
        success: true,
        message: "You don't have any notes yet. Tell me to save a note and I'll create it!",
        cardType: "notes",
        cardData: { notes: [] },
        agentUsed: "notes"
      };
    }
    const pinned = notes.filter((n) => n.pinned);
    const recent = notes.filter((n) => !n.pinned).slice(0, 8);
    return {
      success: true,
      message: `You have ${notes.length} note${notes.length !== 1 ? "s" : ""}${pinned.length > 0 ? `, including ${pinned.length} pinned` : ""}.`,
      cardType: "notes",
      cardData: { notes: [...pinned, ...recent].slice(0, 10) },
      agentUsed: "notes"
    };
  }
}

class FocusAgent {
  settings;
  constructor(settings) {
    this.settings = settings;
  }
  async execute(userMessage, entities) {
    const subAction = this.detectSubAction(userMessage);
    switch (subAction) {
      case "start":
        return this.startFocus(userMessage, entities);
      case "stop":
        return this.stopFocus();
      case "pause":
        return this.pauseFocus();
      case "resume":
        return this.resumeFocus();
      case "status":
        return this.getFocusStatus();
      default:
        return this.startFocus(userMessage, entities);
    }
  }
  detectSubAction(message) {
    const lower = message.toLowerCase();
    if (lower.match(/\b(stop|end|cancel|quit)\b/)) return "stop";
    if (lower.match(/\b(pause|hold)\b/)) return "pause";
    if (lower.match(/\b(resume|continue|unpause)\b/)) return "resume";
    if (lower.match(/\b(status|how|current|check)\b/)) return "status";
    return "start";
  }
  async startFocus(userMessage, entities) {
    const existing = await StorageService.getCurrentFocusSession();
    if (existing && existing.status === "running") {
      return {
        success: false,
        message: 'A focus session is already running. Say "pause focus" or "stop focus" first.',
        cardType: "focus",
        cardData: { session: existing },
        agentUsed: "focus"
      };
    }
    let duration = 25;
    if (entities.duration) {
      duration = parseInt(entities.duration);
    } else {
      const durationMatch = userMessage.match(/(\d+)\s*(?:minute|min|mins|m)/i);
      if (durationMatch) duration = parseInt(durationMatch[1]);
      else if (userMessage.match(/\b(pomodoro|25)\b/i)) duration = 25;
      else if (userMessage.match(/\b45\b/)) duration = 45;
      else if (userMessage.match(/\b60|1\s*hour\b/i)) duration = 60;
      else if (userMessage.match(/\b90\b/)) duration = 90;
    }
    const session = {
      id: `focus_${Date.now()}`,
      duration: duration * 60 * 1e3,
      startTime: Date.now(),
      status: "running",
      type: duration === 25 ? "pomodoro" : "custom",
      completedCycles: 0
    };
    await StorageService.saveCurrentFocusSession(session);
    chrome.alarms.create(`focus_end_${session.id}`, {
      when: Date.now() + session.duration
    });
    if (this.settings.focusNotifications) {
      await NotificationService.showFocusSession("start", duration);
    }
    return {
      success: true,
      message: `Focus mode activated! Your ${duration}-minute session has started. I'll notify you when it's complete. Stay focused, ${this.settings.name}!`,
      cardType: "focus",
      cardData: {
        session,
        message: `${duration} minute focus session started`,
        remainingTime: duration * 60 * 1e3
      },
      agentUsed: "focus"
    };
  }
  async stopFocus() {
    const session = await StorageService.getCurrentFocusSession();
    if (!session) {
      return {
        success: false,
        message: "No active focus session found.",
        agentUsed: "focus"
      };
    }
    const elapsed = Date.now() - session.startTime;
    const completedSession = {
      ...session,
      endTime: Date.now(),
      status: "stopped"
    };
    chrome.alarms.clear(`focus_end_${session.id}`);
    await StorageService.saveFocusSession(completedSession);
    await StorageService.saveCurrentFocusSession(null);
    const elapsedMinutes = Math.round(elapsed / 6e4);
    return {
      success: true,
      message: `Focus session stopped. You focused for ${elapsedMinutes} minute${elapsedMinutes !== 1 ? "s" : ""}. Great effort!`,
      cardType: "focus",
      cardData: { session: completedSession },
      agentUsed: "focus"
    };
  }
  async pauseFocus() {
    const session = await StorageService.getCurrentFocusSession();
    if (!session || session.status !== "running") {
      return { success: false, message: "No running focus session to pause.", agentUsed: "focus" };
    }
    const updated = { ...session, status: "paused" };
    chrome.alarms.clear(`focus_end_${session.id}`);
    await StorageService.saveCurrentFocusSession(updated);
    return {
      success: true,
      message: 'Focus session paused. Say "resume focus" when you are ready to continue.',
      cardType: "focus",
      cardData: { session: updated },
      agentUsed: "focus"
    };
  }
  async resumeFocus() {
    const session = await StorageService.getCurrentFocusSession();
    if (!session || session.status !== "paused") {
      return { success: false, message: "No paused focus session to resume.", agentUsed: "focus" };
    }
    const elapsed = session.endTime ? session.endTime - session.startTime : 0;
    const remaining = session.duration - elapsed;
    const updated = {
      ...session,
      startTime: Date.now() - elapsed,
      status: "running",
      endTime: void 0
    };
    chrome.alarms.create(`focus_end_${session.id}`, {
      when: Date.now() + remaining
    });
    await StorageService.saveCurrentFocusSession(updated);
    return {
      success: true,
      message: `Focus session resumed! ${Math.round(remaining / 6e4)} minutes remaining.`,
      cardType: "focus",
      cardData: { session: updated, remainingTime: remaining },
      agentUsed: "focus"
    };
  }
  async getFocusStatus() {
    const session = await StorageService.getCurrentFocusSession();
    const sessions = await StorageService.getFocusSessions();
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const todaySessions = sessions.filter((s) => {
      return new Date(s.startTime).toISOString().split("T")[0] === today;
    });
    if (!session) {
      return {
        success: true,
        message: todaySessions.length > 0 ? `No active focus session. Today you've completed ${todaySessions.length} focus session${todaySessions.length !== 1 ? "s" : ""}.` : "No active focus session. Say 'start focus mode' to begin!",
        cardType: "focus",
        cardData: { session: null, todayStats: { count: todaySessions.length, totalTime: todaySessions.reduce((s, f) => s + (f.endTime ? f.endTime - f.startTime : 0), 0) } },
        agentUsed: "focus"
      };
    }
    const elapsed = Date.now() - session.startTime;
    const remaining = Math.max(0, session.duration - elapsed);
    return {
      success: true,
      message: `Focus session is ${session.status}. ${Math.round(remaining / 6e4)} minutes remaining.`,
      cardType: "focus",
      cardData: { session, remainingTime: remaining },
      agentUsed: "focus"
    };
  }
  async handleFocusAlarm(alarmName) {
    if (!alarmName.startsWith("focus_end_")) return;
    const session = await StorageService.getCurrentFocusSession();
    if (!session) return;
    const completedSession = {
      ...session,
      endTime: Date.now(),
      status: "completed",
      completedCycles: session.completedCycles + 1
    };
    await StorageService.saveFocusSession(completedSession);
    await StorageService.saveCurrentFocusSession(null);
    const durationMinutes = Math.round(session.duration / 6e4);
    await NotificationService.showFocusSession("end", durationMinutes);
  }
}

class WellnessAgent {
  settings;
  constructor(settings) {
    this.settings = settings;
  }
  async execute(userMessage) {
    const wellness = await StorageService.getWellnessData();
    const workDuration = Date.now() - wellness.workStartTime;
    const timeSinceBreak = Date.now() - wellness.lastBreak;
    const workMinutes = Math.round(workDuration / 6e4);
    const breakMinutes = Math.round(timeSinceBreak / 6e4);
    const wellnessScore = this.calculateWellnessScore(workMinutes, breakMinutes, wellness);
    return {
      success: true,
      message: this.generateWellnessMessage(workMinutes, breakMinutes, wellnessScore),
      cardType: "wellness",
      cardData: {
        workDuration: workMinutes,
        timeSinceBreak: breakMinutes,
        wellnessScore,
        waterReminders: wellness.waterReminders,
        stretchReminders: wellness.stretchReminders,
        recommendations: this.getRecommendations(workMinutes, breakMinutes)
      },
      agentUsed: "wellness"
    };
  }
  calculateWellnessScore(workMinutes, breakMinutes, wellness) {
    let score = 100;
    if (workMinutes > 120) score -= 20;
    else if (workMinutes > 90) score -= 10;
    if (breakMinutes > 120) score -= 30;
    else if (breakMinutes > 90) score -= 15;
    score -= Math.max(0, (wellness.waterReminders - 3) * 5);
    return Math.max(0, Math.min(100, score));
  }
  generateWellnessMessage(workMinutes, breakMinutes, score) {
    const name = this.settings.name || "User";
    const isHinglish = this.settings.language === "hi" || this.settings.language === "hinglish";
    if (workMinutes > 120) {
      return isHinglish ? `${name}, aapne ${workMinutes} minute se lagaatar kaam kiya! Abhi 5-10 minute ka break lo, aankhon ko rest do aur thoda paani piyo. 🧘` : `${name}, you've been working for ${workMinutes} minutes straight! Please take a 5-10 minute break, rest your eyes, and drink some water.`;
    }
    if (breakMinutes > 90) {
      return isHinglish ? `${name}, ${breakMinutes} minute ho gaye bina break ke. Thoda rest karo, body ko bhi zaroorat hai! 💆` : `${name}, it's been ${breakMinutes} minutes since your last break. Consider taking a short break.`;
    }
    if (score >= 80) {
      return isHinglish ? `${name}, aapki wellness achhi hai! ${workMinutes} minute kaam kiya aur breaks bhi le rahe ho. Aise hi chalte raho! 💪` : `${name}, your wellness looks good! ${workMinutes} minutes of work with regular breaks. Keep it up!`;
    }
    return isHinglish ? `${name}, aaj ${workMinutes} minute kaam kiya. Wellness score: ${score}%. Khayaal rakhna apna! 💚` : `${name}, ${workMinutes} minutes of work today. Wellness score: ${score}%.`;
  }
  getRecommendations(workMinutes, breakMinutes) {
    const recs = [];
    if (workMinutes > 90) recs.push("Take a 5-10 minute break");
    if (breakMinutes > 60) recs.push("Get up and move around");
    recs.push("Drink a glass of water");
    recs.push("Practice the 20-20-20 rule for eye health");
    if (workMinutes > 60) recs.push("Do some light stretching");
    return recs.slice(0, 3);
  }
  async checkAndSendWellnessReminders() {
    if (!this.settings.wellnessEnabled) return null;
    const wellness = await StorageService.getWellnessData();
    const now = Date.now();
    const timeSinceBreak = (now - wellness.lastBreak) / 6e4;
    const breakInterval = this.settings.breakInterval;
    if (timeSinceBreak >= breakInterval) {
      await NotificationService.showWellness("break");
      await StorageService.saveWellnessData({ lastBreak: now });
      return this.buildBreakMessage(Math.round(timeSinceBreak));
    }
    return null;
  }
  async setupWellnessAlarms() {
    const settings = this.settings;
    chrome.alarms.create("wellness_check", { periodInMinutes: 5 });
    chrome.alarms.create("water_reminder", { periodInMinutes: settings.waterReminderInterval });
    chrome.alarms.create("eye_reminder", { periodInMinutes: 20 });
    chrome.alarms.create("long_work_check", { periodInMinutes: 30 });
    await StorageService.saveWellnessData({ workStartTime: Date.now() });
  }
  async handleWellnessAlarm(alarmName) {
    const name = this.settings.name || "User";
    const isHinglish = this.settings.language === "hi" || this.settings.language === "hinglish";
    switch (alarmName) {
      case "water_reminder": {
        await NotificationService.showWellness("water");
        await StorageService.saveWellnessData({
          waterReminders: (await StorageService.getWellnessData()).waterReminders + 1
        });
        return pickRandom(isHinglish ? [
          `${name}, paani piya kya? Ek glass paani abhi piyo, dimag aur aankhein fresh rahenge! 💧`,
          `Hey ${name}! Hydration time — ek glass paani peena mat bhulo. 💧`,
          `${name}, body ko paani chahiye! Abhi ek glass lo. 💧`
        ] : [
          `${name}, time for a glass of water! Stay hydrated for better focus. 💧`,
          `Hydration check, ${name}. Drink some water now! 💧`
        ]);
      }
      case "eye_reminder": {
        await NotificationService.showWellness("eye");
        await StorageService.saveWellnessData({
          eyeReminders: (await StorageService.getWellnessData()).eyeReminders + 1
        });
        return pickRandom(isHinglish ? [
          `${name}, aankhon ko rest do! 20-20-20 rule: 20 second ke liye 20 feet door dekho. 👁️`,
          `${name}, screen se thodi der door dekho — aankhein bhi break maangti hain! 👁️`
        ] : [
          `${name}, eye break time! Look 20 feet away for 20 seconds. 20-20-20 rule! 👁️`,
          `${name}, rest your eyes — look away from the screen for a moment. 👁️`
        ]);
      }
      case "long_work_check": {
        return this.checkLongWorkSession(name, isHinglish);
      }
      case "wellness_check": {
        return this.checkAndSendWellnessReminders();
      }
      default:
        return null;
    }
  }
  async checkLongWorkSession(name, isHinglish) {
    const wellness = await StorageService.getWellnessData();
    const workMinutes = Math.round((Date.now() - wellness.workStartTime) / 6e4);
    const timeSinceBreak = Math.round((Date.now() - wellness.lastBreak) / 6e4);
    const milestones = [120, 180, 240, 300];
    const hitMilestone = milestones.find(
      (m) => workMinutes >= m && workMinutes < m + 30 && timeSinceBreak >= m
    );
    if (!hitMilestone) return null;
    await NotificationService.showWellness("break");
    await StorageService.saveWellnessData({ lastBreak: Date.now() });
    const hours = Math.floor(hitMilestone / 60);
    return pickRandom(isHinglish ? [
      `${name}, ${hours} ghante ho gaye hain lagaatar kaam karte karte! Aankhon ko rest do, uthke thoda stretch karo. 🧘`,
      `Arre ${name}! ${hours} ghante bina break ke — abhi 5-10 minute ka break lo. Paani bhi piyo! 💧👁️`,
      `${name}, ${hours} hour ho gaye! Body aur aankhen dono ko break chahiye. Zara uthke chalte hain. 🏃`
    ] : [
      `${name}, you've been working for ${hours} hour${hours > 1 ? "s" : ""}! Please take a break and rest your eyes. 👁️`,
      `${name}, ${hours}h work session! Step away, stretch, and rest your eyes for a few minutes. 🧘`
    ]);
  }
  buildBreakMessage(minutesSinceBreak) {
    const name = this.settings.name || "User";
    const isHinglish = this.settings.language === "hi" || this.settings.language === "hinglish";
    return isHinglish ? `${name}, ${minutesSinceBreak} minute ho gaye bina break ke. Thoda rest karo! ☕` : `${name}, you've been at it for ${minutesSinceBreak} minutes. Time for a short break! ☕`;
  }
}
function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

class ActivityAgent {
  settings;
  constructor(settings) {
    this.settings = settings;
  }
  async execute(userMessage, entities) {
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const daily = await StorageService.getDailyActivity(today);
    const stats = await ActivityTracker.getTodayStats();
    if (!daily && stats.totalTime === 0) {
      return {
        success: true,
        message: "I haven't tracked any browser activity yet today. Start browsing and I'll analyze your productivity patterns!",
        cardType: "analytics",
        cardData: { empty: true },
        agentUsed: "activity"
      };
    }
    const topSite = stats.topSites[0];
    const focusSessions = await StorageService.getFocusSessions();
    const todayFocus = focusSessions.filter((s) => {
      return new Date(s.startTime).toISOString().split("T")[0] === today && s.status === "completed";
    });
    const totalFocusTime = todayFocus.reduce((sum, s) => sum + (s.endTime ? s.endTime - s.startTime : 0), 0);
    return {
      success: true,
      message: this.generateActivityMessage(stats, topSite?.domain, totalFocusTime),
      cardType: "analytics",
      cardData: {
        productivityScore: stats.productivityScore,
        totalTime: stats.totalTime,
        productiveTime: stats.productiveTime,
        distractionTime: stats.distractionTime,
        topSites: stats.topSites.slice(0, 8),
        focusSessions: todayFocus.length,
        totalFocusTime,
        date: today
      },
      agentUsed: "activity"
    };
  }
  generateActivityMessage(stats, topSite, focusTime) {
    const totalHours = (stats.totalTime / 36e5).toFixed(1);
    const productiveHours = (stats.productiveTime / 36e5).toFixed(1);
    const score = stats.productivityScore;
    let message = `Today's activity: ${totalHours}h total browsing time, ${productiveHours}h productive.`;
    if (score >= 80) {
      message += ` Excellent productivity score of ${score}%! `;
    } else if (score >= 60) {
      message += ` Good productivity score of ${score}%. `;
    } else {
      message += ` Productivity score: ${score}%. Consider reducing distractions. `;
    }
    if (topSite) message += `Most used: ${topSite}.`;
    if (focusTime > 0) message += ` Focus time: ${(focusTime / 36e5).toFixed(1)}h.`;
    return message;
  }
}

class SummaryAgent {
  ai;
  settings;
  constructor(ai, settings) {
    this.ai = ai;
    this.settings = settings;
  }
  async execute() {
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const summary = await this.generateDailySummary(today);
    return {
      success: true,
      message: this.formatSummaryMessage(summary),
      cardType: "summary",
      cardData: summary,
      agentUsed: "summary"
    };
  }
  async generateDailySummary(date) {
    const stats = await ActivityTracker.getTodayStats();
    const todos = await StorageService.getTodos();
    const notes = await StorageService.getNotes();
    const reminders = await StorageService.getReminders();
    const wellness = await StorageService.getWellnessData();
    const focusSessions = await StorageService.getFocusSessions();
    const todayTodos = todos.filter((t) => {
      const created = new Date(t.createdAt).toISOString().split("T")[0];
      return created === date || t.completedAt && new Date(t.completedAt).toISOString().split("T")[0] === date;
    });
    const completedTodos = todayTodos.filter((t) => t.completed);
    const todayFocus = focusSessions.filter((s) => {
      return new Date(s.startTime).toISOString().split("T")[0] === date && s.status === "completed";
    });
    const totalFocusTime = todayFocus.reduce((sum, s) => sum + (s.endTime ? s.endTime - s.startTime : 0), 0);
    const todayNotes = notes.filter((n) => {
      return new Date(n.createdAt).toISOString().split("T")[0] === date;
    });
    const workDuration = Date.now() - wellness.workStartTime;
    const wellnessScore = this.calculateWellnessScore(workDuration, wellness);
    const insights = await this.generateInsights({
      productivityScore: stats.productivityScore,
      focusSessions: todayFocus.length,
      completedTasks: completedTodos.length,
      totalTasks: todayTodos.length,
      wellnessScore
    });
    const summary = {
      date,
      productivityScore: stats.productivityScore,
      focusedWork: totalFocusTime,
      breaksCount: wellness.waterReminders + wellness.stretchReminders,
      tasksCompleted: completedTodos.length,
      tasksTotal: todayTodos.length,
      topSite: stats.topSites[0]?.domain || "N/A",
      totalBrowsingTime: stats.totalTime,
      wellnessScore,
      notesCreated: todayNotes.length,
      remindersCompleted: reminders.filter((r) => r.lastTriggered && new Date(r.lastTriggered).toISOString().split("T")[0] === date).length,
      insights
    };
    await StorageService.saveDailySummary(summary);
    return summary;
  }
  calculateWellnessScore(workDuration, wellness) {
    const workHours = workDuration / 36e5;
    let score = 100;
    if (workHours > 10) score -= 30;
    else if (workHours > 8) score -= 15;
    if (wellness.waterReminders < 3) score -= 10;
    if (wellness.stretchReminders < 2) score -= 10;
    return Math.max(0, Math.min(100, score));
  }
  async generateInsights(data) {
    try {
      const prompt = `Generate 3 short, actionable insights for a user's daily productivity report. Be encouraging and specific.

Data:
- Productivity Score: ${data.productivityScore}%
- Focus Sessions: ${data.focusSessions}
- Tasks: ${data.completedTasks}/${data.totalTasks} completed
- Wellness Score: ${data.wellnessScore}%

Return a JSON array of 3 insight strings, each under 80 characters. No markdown, just clean JSON array.`;
      const response = await this.ai.complete(
        [{ role: "user", content: prompt }],
        void 0,
        256
      );
      const insights = JSON.parse(response.content.replace(/```json\n?|\n?```/g, "").trim());
      return Array.isArray(insights) ? insights : this.getDefaultInsights(data);
    } catch {
      return this.getDefaultInsights(data);
    }
  }
  getDefaultInsights(data) {
    const insights = [];
    if (data.productivityScore >= 80) {
      insights.push("Outstanding productivity today! Keep up the excellent work.");
    } else if (data.productivityScore >= 60) {
      insights.push("Good productivity. Try reducing time on distraction sites tomorrow.");
    } else {
      insights.push("Consider using focus mode to boost productivity tomorrow.");
    }
    if (data.focusSessions >= 3) {
      insights.push(`Great deep work! ${data.focusSessions} focus sessions completed.`);
    } else {
      insights.push("Try scheduling more focused work sessions for better flow.");
    }
    if (data.completedTasks > 0) {
      insights.push(`You completed ${data.completedTasks} task${data.completedTasks !== 1 ? "s" : ""} today!`);
    } else {
      insights.push("Add tasks to your list to better track your accomplishments.");
    }
    return insights;
  }
  formatSummaryMessage(summary) {
    const focusHours = (summary.focusedWork / 36e5).toFixed(1);
    const browseHours = (summary.totalBrowsingTime / 36e5).toFixed(1);
    return `Here's your daily summary, ${this.settings.name}! Productivity: ${summary.productivityScore}%, Focus time: ${focusHours}h, Tasks completed: ${summary.tasksCompleted}/${summary.tasksTotal}, Browsing: ${browseHours}h, Wellness: ${summary.wellnessScore}%.`;
  }
  async generateAndScheduleEndOfDay() {
    const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
    const summary = await this.generateDailySummary(today);
    await NotificationService.showDailySummary(summary.productivityScore);
  }
}

class MasterAgent {
  ai;
  settings;
  constructor(settings) {
    this.settings = settings;
    this.ai = new AIService(settings);
  }
  async process(userMessage) {
    try {
      const { intent, entities } = await this.ai.detectIntent(userMessage);
      switch (intent) {
        case "weather":
          return new WeatherAgent(this.settings).execute(entities);
        case "todo":
          return new TodoAgent(this.ai, this.settings).execute(intent, userMessage, entities);
        case "reminder":
          return new ReminderAgent(this.ai, this.settings).execute(userMessage, entities);
        case "note":
          return new NotesAgent(this.ai, this.settings).execute(userMessage, entities);
        case "focus":
          return new FocusAgent(this.settings).execute(userMessage, entities);
        case "wellness":
          return new WellnessAgent(this.settings).execute(userMessage);
        case "activity":
          return new ActivityAgent(this.settings).execute(userMessage, entities);
        case "summary":
          return new SummaryAgent(this.ai, this.settings).execute();
        case "settings":
          return this.handleSettings(userMessage, entities);
        case "chat":
        default:
          return this.handleChat(userMessage);
      }
    } catch (error) {
      console.error("MasterAgent error:", error);
      return {
        success: false,
        message: `I encountered an error: ${error instanceof Error ? error.message : "Unknown error"}. Please check your API key in settings.`,
        agentUsed: "master",
        error: String(error)
      };
    }
  }
  async handleChat(userMessage) {
    const history = await StorageService.getConversationHistory();
    const recentMessages = history?.messages.slice(-10) ?? [];
    const wellness = await StorageService.getWellnessData();
    const workMinutes = Math.round((Date.now() - wellness.workStartTime) / 6e4);
    const systemPrompt = this.buildSystemPrompt(workMinutes, userMessage);
    const messages = [
      ...recentMessages.map((m) => ({
        role: m.role,
        content: m.content
      })),
      { role: "user", content: userMessage }
    ];
    const response = await this.ai.complete(messages, systemPrompt, 512);
    return {
      success: true,
      message: response.content,
      cardType: "text",
      agentUsed: "master"
    };
  }
  buildSystemPrompt(workMinutes, userMessage) {
    const hour = (/* @__PURE__ */ new Date()).getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const languageInstruction = "Respond only in English. Do not reply in Hindi or Hinglish for now.";
    return `You are AI Personal Assistant, an intelligent AI personal assistant for ${this.settings.name}. You are professional, friendly, concise, and genuinely helpful.

Current context:
- Time: ${(/* @__PURE__ */ new Date()).toLocaleTimeString()} (${greeting})
- Work duration today: ${workMinutes} minutes
- User's city: ${this.settings.city}
- Language preference: English only

Personality:
- Address the user as "${this.settings.name}"
- Be proactive in suggestions
- Keep responses concise but complete
- Show personality and warmth
- Use a helpful, slightly formal tone

For capability questions, tell the user you can: check weather, manage todos, set reminders, take notes, track focus sessions, monitor productivity, provide wellness reminders, and generate daily summaries.

Language: ${languageInstruction}`;
  }
  async handleSettings(userMessage, entities) {
    if (entities.city) {
      await StorageService.saveSettings({ city: entities.city });
      return {
        success: true,
        message: `I've updated your default city to ${entities.city}.`,
        agentUsed: "master"
      };
    }
    if (entities.name) {
      await StorageService.saveSettings({ name: entities.name });
      return {
        success: true,
        message: `I'll call you ${entities.name} from now on.`,
        agentUsed: "master"
      };
    }
    return {
      success: true,
      message: "You can update your settings from the Settings panel. What would you like to change?",
      agentUsed: "master"
    };
  }
  async generateGreeting() {
    const hour = (/* @__PURE__ */ new Date()).getHours();
    const name = this.settings.name;
    let greeting = "";
    if (hour < 12) greeting = `Good morning, ${name}!`;
    else if (hour < 17) greeting = `Good afternoon, ${name}.`;
    else greeting = `Good evening, ${name}.`;
    const todos = await StorageService.getTodos();
    const pending = todos.filter((t) => !t.completed).length;
    const wellness = await StorageService.getWellnessData();
    const workMinutes = Math.round((Date.now() - wellness.workStartTime) / 6e4);
    let context = "";
    if (pending > 0) context += ` You have ${pending} pending task${pending !== 1 ? "s" : ""}.`;
    if (workMinutes > 90) context += ` You've been working for ${workMinutes} minutes — consider taking a break.`;
    return greeting + context + " How can I assist you today?";
  }
}

const IDLE_THRESHOLD_SECONDS = 120;
const WELLNESS_THRESHOLDS = {
  BREAK_REMINDER_MINUTES: 90,
  // Suggest break after 90 min active
  WALK_REMINDER_MINUTES: 120,
  // Water reminder every 60 min
  EYE_REMINDER_MINUTES: 20,
  // Eye rest every 20 min (20-20-20 rule)
  STRETCH_REMINDER_MINUTES: 45
  // Stretch every 45 min
};
let currentIdleState = {
  state: "active",
  since: Date.now(),
  lastActiveTime: Date.now(),
  continuousActiveMs: 0,
  continuousIdleMs: 0,
  totalActiveToday: 0,
  totalIdleToday: 0,
  sessionStartTime: Date.now()
};
let lastWellnessReminder = {};
const IdleDetector = {
  async initialize() {
    chrome.idle.setDetectionInterval(IDLE_THRESHOLD_SECONDS);
    chrome.idle.onStateChanged.addListener(async (state) => {
      await this.handleStateChange(state);
    });
    chrome.alarms.create("idle_wellness_check", { periodInMinutes: 5 });
    console.log("IdleDetector initialized");
  },
  async handleStateChange(newState) {
    const now = Date.now();
    const prevState = currentIdleState.state;
    const timeSinceLast = now - currentIdleState.since;
    if (prevState === "active" && (newState === "idle" || newState === "locked")) {
      currentIdleState.continuousActiveMs += timeSinceLast;
      currentIdleState.totalActiveToday += timeSinceLast;
      currentIdleState.state = newState;
      currentIdleState.since = now;
      await this.broadcastStateChange(newState);
    } else if ((prevState === "idle" || prevState === "locked") && newState === "active") {
      currentIdleState.continuousIdleMs += timeSinceLast;
      currentIdleState.totalIdleToday += timeSinceLast;
      currentIdleState.state = "active";
      currentIdleState.since = now;
      currentIdleState.lastActiveTime = now;
      const idleMinutes = Math.round(timeSinceLast / 6e4);
      if (idleMinutes >= 5) {
        currentIdleState.continuousActiveMs = 0;
        await this.showWelcomeBack(idleMinutes);
      }
      await this.broadcastStateChange("active");
    }
    await this.saveIdleState();
  },
  async checkWellness() {
    const settings = await StorageService.getSettings();
    if (!settings.wellnessEnabled) return;
    const now = Date.now();
    const continuousActiveMinutes = currentIdleState.continuousActiveMs / 6e4;
    if (currentIdleState.state !== "active") return;
    if (continuousActiveMinutes >= WELLNESS_THRESHOLDS.BREAK_REMINDER_MINUTES) {
      if (this.shouldSendReminder("break", 30)) {
        await NotificationService.show("wellness_break", {
          title: "☕ Time for a Break!",
          message: `You've been actively working for ${Math.round(continuousActiveMinutes)} minutes. Take a 5-10 minute break to stay sharp!`
        });
        lastWellnessReminder["break"] = now;
        await this.broadcastWellnessAlert("break", Math.round(continuousActiveMinutes));
      }
    }
    if (continuousActiveMinutes >= WELLNESS_THRESHOLDS.WALK_REMINDER_MINUTES) {
      if (this.shouldSendReminder("walk", 60)) {
        await NotificationService.show("wellness_walk", {
          title: "🚶 Time to Walk!",
          message: `You've been sitting for ${Math.round(continuousActiveMinutes)} minutes. A 5-10 minute walk will boost your energy and focus!`
        });
        lastWellnessReminder["walk"] = now;
        await this.broadcastWellnessAlert("walk", Math.round(continuousActiveMinutes));
      }
    }
    if (this.shouldSendReminder("water", settings.waterReminderInterval)) {
      await NotificationService.showWellness("water");
      lastWellnessReminder["water"] = now;
      await this.broadcastWellnessAlert("water", 0);
    }
    if (this.shouldSendReminder("eye", WELLNESS_THRESHOLDS.EYE_REMINDER_MINUTES)) {
      await NotificationService.show("wellness_eye", {
        title: "👁️ 20-20-20 Eye Rule",
        message: "Look at something 20 feet away for 20 seconds to reduce eye strain."
      });
      lastWellnessReminder["eye"] = now;
    }
    if (this.shouldSendReminder("stretch", WELLNESS_THRESHOLDS.STRETCH_REMINDER_MINUTES)) {
      await NotificationService.showWellness("stretch");
      lastWellnessReminder["stretch"] = now;
    }
  },
  shouldSendReminder(type, intervalMinutes) {
    const last = lastWellnessReminder[type];
    if (!last) {
      lastWellnessReminder[type] = Date.now();
      return false;
    }
    const minutesSinceLast = (Date.now() - last) / 6e4;
    return minutesSinceLast >= intervalMinutes;
  },
  async showWelcomeBack(idleMinutes) {
    let message = "";
    if (idleMinutes >= 60) {
      message = `Welcome back! You were away for ${Math.round(idleMinutes / 60 * 10) / 10} hours. Ready to continue?`;
    } else if (idleMinutes >= 15) {
      message = `Welcome back! Took a ${idleMinutes}-minute break. Hope you feel refreshed!`;
    } else {
      message = `Welcome back! Quick ${idleMinutes}-minute break done.`;
    }
    chrome.runtime.sendMessage({
      type: "IDLE_WELCOME_BACK",
      payload: { message, idleMinutes }
    }).catch(() => {
    });
  },
  async broadcastStateChange(state) {
    chrome.runtime.sendMessage({
      type: "IDLE_STATE_CHANGED",
      payload: {
        state,
        since: currentIdleState.since,
        continuousActiveMs: currentIdleState.continuousActiveMs,
        continuousIdleMs: currentIdleState.continuousIdleMs
      }
    }).catch(() => {
    });
  },
  async broadcastWellnessAlert(type, durationMinutes) {
    const messages = {
      break: {
        title: "☕ Break Time",
        message: `You've been active for ${durationMinutes} minutes. Consider a short break!`
      },
      walk: {
        title: "🚶 Go for a Walk",
        message: `${durationMinutes} minutes of sitting — your body needs movement!`
      },
      water: {
        title: "💧 Hydration Reminder",
        message: "Drink a glass of water to stay hydrated and focused."
      }
    };
    chrome.runtime.sendMessage({
      type: "WELLNESS_ALERT",
      payload: { alertType: type, ...messages[type], durationMinutes }
    }).catch(() => {
    });
  },
  getIdleState() {
    return { ...currentIdleState };
  },
  async saveIdleState() {
    await StorageService.saveWellnessData({
      workStreak: Math.round(currentIdleState.continuousActiveMs / 6e4),
      lastBreak: currentIdleState.state !== "active" ? currentIdleState.since : currentIdleState.lastActiveTime
    });
  },
  getCurrentStats() {
    const continuousActiveMinutes = Math.round(currentIdleState.continuousActiveMs / 6e4);
    const continuousIdleMinutes = Math.round(currentIdleState.continuousIdleMs / 6e4);
    const totalActiveHours = parseFloat((currentIdleState.totalActiveToday / 36e5).toFixed(1));
    const sessionDurationHours = parseFloat(((Date.now() - currentIdleState.sessionStartTime) / 36e5).toFixed(1));
    return {
      state: currentIdleState.state,
      continuousActiveMinutes,
      continuousIdleMinutes,
      totalActiveHours,
      sessionDurationHours
    };
  }
};

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === "install") {
    console.log("AI Personal Assistant installed");
    await setupInitialState();
    chrome.sidePanel.open({ windowId: (await chrome.windows.getCurrent()).id });
  } else if (details.reason === "update") {
    console.log("AI Personal Assistant updated");
  }
});
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender, sendResponse);
  return true;
});
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  await ActivityTracker.onTabActivated(activeInfo.tabId);
});
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    await ActivityTracker.onTabUpdated(tabId, tab.url, tab.title);
  }
});
chrome.alarms.onAlarm.addListener(async (alarm) => {
  await handleAlarm(alarm.name);
});
chrome.notifications.onClicked.addListener((notificationId) => {
  chrome.runtime.sendMessage({ type: "NOTIFICATION_CLICKED", payload: { notificationId } });
  chrome.sidePanel.open({ windowId: void 0 }).catch(() => {
  });
});
chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
  chrome.notifications.clear(notificationId);
});
chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ windowId: tab.windowId });
});
async function setupInitialState() {
  const settings = await StorageService.getSettings();
  const wellness = new WellnessAgent(settings);
  await wellness.setupWellnessAlarms();
  await IdleDetector.initialize();
  chrome.alarms.create("daily_summary", { periodInMinutes: 60 });
  chrome.alarms.create("save_activity", { periodInMinutes: 5 });
  if (settings.proactiveChatEnabled) {
    chrome.alarms.create("proactive_checkin", {
      periodInMinutes: settings.proactiveChatInterval || 45
    });
  }
}
async function handleMessage(message, sender, sendResponse) {
  try {
    const settings = await StorageService.getSettings();
    switch (message.type) {
      case "CHAT_MESSAGE": {
        const agent = new MasterAgent(settings);
        const response = await agent.process(message.payload?.message);
        await saveToConversationHistory(
          message.payload?.message,
          response.message
        );
        sendResponse({ success: true, data: response });
        break;
      }
      case "GET_GREETING": {
        const agent = new MasterAgent(settings);
        const greeting = await agent.generateGreeting();
        sendResponse({ success: true, data: greeting });
        break;
      }
      case "GET_TODOS": {
        const todos = await StorageService.getTodos();
        sendResponse({ success: true, data: todos });
        break;
      }
      case "SAVE_TODO": {
        await StorageService.saveTodo(message.payload?.todo);
        sendResponse({ success: true });
        break;
      }
      case "UPDATE_TODO": {
        await StorageService.updateTodo(
          message.payload?.id,
          message.payload?.updates
        );
        sendResponse({ success: true });
        break;
      }
      case "DELETE_TODO": {
        await StorageService.deleteTodo(message.payload?.id);
        sendResponse({ success: true });
        break;
      }
      case "GET_NOTES": {
        const notes = await StorageService.getNotes();
        sendResponse({ success: true, data: notes });
        break;
      }
      case "SAVE_NOTE": {
        await StorageService.saveNote(message.payload?.note);
        sendResponse({ success: true });
        break;
      }
      case "DELETE_NOTE": {
        await StorageService.deleteNote(message.payload?.id);
        sendResponse({ success: true });
        break;
      }
      case "GET_REMINDERS": {
        const reminders = await StorageService.getReminders();
        sendResponse({ success: true, data: reminders });
        break;
      }
      case "GET_ACTIVITY": {
        const stats = await ActivityTracker.getTodayStats();
        sendResponse({ success: true, data: stats });
        break;
      }
      case "GET_FOCUS_SESSION": {
        const session = await StorageService.getCurrentFocusSession();
        sendResponse({ success: true, data: session });
        break;
      }
      case "GET_SETTINGS": {
        sendResponse({ success: true, data: settings });
        break;
      }
      case "SAVE_SETTINGS": {
        await StorageService.saveSettings(message.payload?.settings);
        const nextSettings = await StorageService.getSettings();
        chrome.alarms.clear("proactive_checkin");
        if (nextSettings.proactiveChatEnabled) {
          chrome.alarms.create("proactive_checkin", {
            periodInMinutes: nextSettings.proactiveChatInterval || 45
          });
        }
        sendResponse({ success: true });
        break;
      }
      case "TOGGLE_EXTENSION": {
        const enabled = Boolean(message.payload?.enabled);
        await StorageService.saveSettings({ extensionEnabled: enabled });
        const tabs = await chrome.tabs.query({});
        tabs.forEach((tab) => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_EXTENSION", payload: { enabled } }).catch(() => {
            });
          }
        });
        sendResponse({ success: true });
        break;
      }
      case "GET_DAILY_SUMMARY": {
        const ai = new AIService(settings);
        const summaryAgent = new SummaryAgent(ai, settings);
        const date = message.payload?.date || (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
        const summary = await summaryAgent.generateDailySummary(date);
        sendResponse({ success: true, data: summary });
        break;
      }
      case "GET_IDLE_STATS": {
        const stats = IdleDetector.getCurrentStats();
        sendResponse({ success: true, data: stats });
        break;
      }
      case "GET_CONVERSATION": {
        const history = await StorageService.getConversationHistory();
        sendResponse({ success: true, data: history });
        break;
      }
      case "CLEAR_CONVERSATION": {
        await StorageService.saveConversationHistory({
          messages: [],
          sessionId: `session_${Date.now()}`,
          startTime: Date.now()
        });
        sendResponse({ success: true });
        break;
      }
      case "TTS_SPEAK": {
        const { text, lang, rate, pitch, voiceName: vName, requestId } = message.payload || {};
        const tabId = sender.tab?.id;
        chrome.tts.stop();
        const safeText = String(text || "").slice(0, 500);
        const ttsOpts = {
          lang: lang || "en-IN",
          rate: Math.min(Math.max(Number(rate) || 0.9, 0.1), 3),
          pitch: Math.min(Math.max(Number(pitch) || 1, 0), 2),
          volume: 1,
          onEvent: (ev) => {
            if ((ev.type === "end" || ev.type === "error" || ev.type === "cancelled") && tabId) {
              chrome.tabs.sendMessage(tabId, { type: "TTS_DONE", payload: { requestId } }).catch(() => {
              });
            }
          }
        };
        if (vName) ttsOpts.voiceName = vName;
        chrome.tts.speak(safeText, ttsOpts, () => {
          if (chrome.runtime.lastError && tabId) {
            chrome.tabs.sendMessage(tabId, { type: "TTS_FALLBACK", payload: { requestId } }).catch(() => {
            });
          }
        });
        sendResponse({ success: true });
        break;
      }
      case "TTS_STOP": {
        chrome.tts.stop();
        sendResponse({ success: true });
        break;
      }
      default:
        sendResponse({ success: false, error: "Unknown message type" });
    }
  } catch (error) {
    console.error("Background handler error:", error);
    sendResponse({ success: false, error: String(error) });
  }
}
async function handleAlarm(alarmName) {
  const settings = await StorageService.getSettings();
  if (alarmName.startsWith("reminder_")) {
    const ai = new AIService(settings);
    const agent = new ReminderAgent(ai, settings);
    await agent.handleAlarmFired(alarmName);
    return;
  }
  if (alarmName.startsWith("focus_end_")) {
    const agent = new FocusAgent(settings);
    await agent.handleFocusAlarm(alarmName);
    return;
  }
  switch (alarmName) {
    case "water_reminder":
    case "eye_reminder":
    case "wellness_check":
    case "long_work_check": {
      const agent = new WellnessAgent(settings);
      const chatMessage = await agent.handleWellnessAlarm(alarmName);
      if (chatMessage) {
        await saveAssistantMessageToHistory(chatMessage, "wellness");
        chrome.runtime.sendMessage({
          type: "WELLNESS_ALERT",
          payload: { message: chatMessage, title: "Wellness Reminder" }
        }).catch(() => {
        });
      }
      break;
    }
    case "daily_summary": {
      const now = /* @__PURE__ */ new Date();
      if (now.getHours() === 18 && now.getMinutes() < 60) {
        const ai = new AIService(settings);
        const agent = new SummaryAgent(ai, settings);
        await agent.generateAndScheduleEndOfDay();
      }
      break;
    }
    case "save_activity": {
      await ActivityTracker.saveCurrentTab();
      break;
    }
    case "proactive_checkin": {
      await handleProactiveCheckIn(settings);
      break;
    }
    case "idle_wellness_check": {
      await IdleDetector.checkWellness();
      break;
    }
  }
}
async function handleProactiveCheckIn(settings) {
  if (!settings.extensionEnabled || !settings.proactiveChatEnabled) return;
  const idleStats = IdleDetector.getCurrentStats();
  if (idleStats.state !== "active") return;
  const [startHour, startMinute] = settings.workStartTime.split(":").map(Number);
  const [endHour, endMinute] = settings.workEndTime.split(":").map(Number);
  const now = /* @__PURE__ */ new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = startHour * 60 + startMinute;
  const endMinutes = endHour * 60 + endMinute;
  if (currentMinutes < startMinutes || currentMinutes > endMinutes) return;
  const pendingTodos = (await StorageService.getTodos()).filter((todo) => !todo.completed).length;
  const activity = await ActivityTracker.getTodayStats();
  const messages = [
    `Hey ${settings.name}, quick check-in. You have ${pendingTodos} pending task${pendingTodos === 1 ? "" : "s"}. Need help prioritizing?`,
    `Still with you, ${settings.name}. Productivity is at ${activity.productivityScore}%. Want to start a short focus session?`,
    "Small reset moment: drink water, relax your shoulders, and tell me what you want to finish next.",
    "I am listening when you need me. What should we work on now?"
  ];
  const message = messages[Math.floor(Math.random() * messages.length)];
  chrome.runtime.sendMessage({
    type: "PROACTIVE_CHECKIN",
    payload: {
      title: "AI Personal Assistant Check-in",
      message,
      speak: settings.voiceEnabled
    }
  }).catch(() => {
  });
  await NotificationService.show(`proactive_checkin_${Date.now()}`, {
    title: "AI Personal Assistant Check-in",
    message
  });
}
async function saveToConversationHistory(userMessage, assistantMessage) {
  const history = await StorageService.getConversationHistory();
  const sessionId = history?.sessionId ?? `session_${Date.now()}`;
  const messages = history?.messages ?? [];
  messages.push({
    id: `msg_${Date.now()}_u`,
    role: "user",
    content: userMessage,
    timestamp: Date.now()
  });
  messages.push({
    id: `msg_${Date.now()}_a`,
    role: "assistant",
    content: assistantMessage,
    timestamp: Date.now()
  });
  await StorageService.saveConversationHistory({
    messages,
    sessionId,
    startTime: history?.startTime ?? Date.now()
  });
}
async function saveAssistantMessageToHistory(content, cardType) {
  const history = await StorageService.getConversationHistory();
  const sessionId = history?.sessionId ?? `session_${Date.now()}`;
  const messages = history?.messages ?? [];
  messages.push({
    id: `msg_${Date.now()}_a`,
    role: "assistant",
    content,
    timestamp: Date.now(),
    cardType,
    agentUsed: "wellness"
  });
  await StorageService.saveConversationHistory({
    messages,
    sessionId,
    startTime: history?.startTime ?? Date.now()
  });
}
console.log("AI Personal Assistant Background Service Worker initialized");
