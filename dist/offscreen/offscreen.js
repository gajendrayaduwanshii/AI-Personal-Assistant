import '../chunks/modulepreload-polyfill-DTsWB9Rp.js';

chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "SPEAK_NOTIFICATION") return;
  const title = sanitize(message.payload?.title ?? "AI Personal Assistant");
  const text = message.payload?.message ?? "";
  if (text) speak(`${title}. ${text}`);
});
async function speak(text) {
  const settings = await getSettings();
  if (settings.voiceEnabled === false || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 260));
  utterance.lang = settings.voiceLanguage || "en-US";
  utterance.rate = settings.voiceRate ?? 0.86;
  utterance.pitch = settings.voicePitch ?? 0.82;
  utterance.volume = 1;
  const voices = await getVoices();
  const preferred = pickVoice(voices, settings.voiceName || "", utterance.lang);
  if (preferred) utterance.voice = preferred;
  window.speechSynthesis.speak(utterance);
}
function getSettings() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, (response) => {
      resolve(response?.data ?? {});
    });
  });
}
function getVoices() {
  const voices = window.speechSynthesis.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => resolve(window.speechSynthesis.getVoices()), 700);
    window.speechSynthesis.onvoiceschanged = () => {
      window.clearTimeout(timeout);
      resolve(window.speechSynthesis.getVoices());
    };
  });
}
function pickVoice(voices, selectedName, lang) {
  if (!voices.length) return void 0;
  const selected = selectedName ? voices.find((voice) => voice.name === selectedName) : void 0;
  if (selected && !isRoboticVoice(selected.name) && !selected.name.toLowerCase().includes("google")) return selected;
  const langPrefix = lang.split("-")[0].toLowerCase();
  const preferredNames = [
    "microsoft guy online",
    "microsoft ryan online",
    "microsoft brian online",
    "microsoft aria online",
    "microsoft jenny online",
    "natural",
    "neural",
    "online"
  ];
  return voices.map((voice) => {
    const name = voice.name.toLowerCase();
    const voiceLang = voice.lang.toLowerCase();
    let score = 0;
    const preferredIndex = preferredNames.findIndex((candidate) => name.includes(candidate));
    if (preferredIndex >= 0) score += 120 - preferredIndex * 6;
    if (isRoboticVoice(name)) score -= 180;
    if (name.includes("google")) score -= 90;
    if (voiceLang === lang.toLowerCase()) score += 40;
    else if (voiceLang.startsWith(langPrefix)) score += 25;
    if (name.includes("premium")) score += 45;
    if (name.includes("natural")) score += 35;
    if (name.includes("neural")) score += 35;
    if (name.includes("online")) score += 20;
    if (name.includes("microsoft")) score += 18;
    if (name.includes("male")) score += 12;
    if (voice.default) score += 5;
    return { voice, score };
  }).sort((a, b) => b.score - a.score)[0]?.voice;
}
function isRoboticVoice(name) {
  const normalized = name.toLowerCase();
  return ["espeak", "flite", "festival", "compact", "default"].some((bad) => normalized.includes(bad));
}
function sanitize(text) {
  return text.replace(/[^\p{L}\p{N}\s:.-]/gu, "").trim();
}
