"""
AI Personal Assistant - Local Fast Server
==========================================
Provides instant responses via:
  1. Keyword matching from conversations.json (0-2ms)
  2. LRU cache for repeated questions (1-5ms)
  3. Ollama streaming proxy (first token ~100-200ms vs 2-3s wait)
  4. Claude / OpenAI / Gemini proxy with caching

Run: python3 server/main.py
Port: 8765
"""

import asyncio
import json
import os
import re
import sys
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

# ─── App ──────────────────────────────────────────────────────────────────────

app = FastAPI(title="AI Personal Assistant Fast Server", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── Conversation bank ────────────────────────────────────────────────────────

conversation_bank: Optional[Dict] = None

def load_conversation_bank() -> Optional[Dict]:
    base = Path(__file__).parent.parent
    candidates = [
        base / "public" / "assistant-conversations.json",
        base / "dist" / "assistant-conversations.json",
    ]
    for path in candidates:
        try:
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data.get("rules"), list):
                    print(f"[FastServer] Loaded {len(data['rules'])} conversation rules from {path}")
                    return data
        except Exception as e:
            continue
    print("[FastServer] WARNING: Could not load conversations.json")
    return None

def normalize(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"[^\w\s]", " ", text)
    text = re.sub(r"\s+", " ", text)
    return text

def score_rule(rule: Dict, normalized_text: str) -> int:
    score = 0
    for phrase in rule.get("phrases", []):
        np = normalize(phrase)
        if np and np in normalized_text:
            score += 12
    for kw in rule.get("keywords", []):
        nk = normalize(kw)
        if not nk:
            continue
        if normalized_text == nk:
            score += 10
        elif nk in normalized_text:
            score += 8 if " " in nk else 4
    return score

def find_json_reply(user_text: str, user_name: str = "User") -> Optional[str]:
    if not conversation_bank:
        return None
    normalized = normalize(user_text)
    best_score = 0
    best_rule = None
    for rule in conversation_bank["rules"]:
        s = score_rule(rule, normalized)
        if s > best_score:
            best_score = s
            best_rule = rule
    if best_score < 4 or not best_rule:
        return None
    import random
    reply = random.choice(best_rule["replies"])
    return reply.replace("{userName}", user_name)

# ─── LRU Cache ────────────────────────────────────────────────────────────────

class LRUCache:
    def __init__(self, max_size: int = 200):
        self.cache: OrderedDict = OrderedDict()
        self.max_size = max_size

    def _key(self, text: str) -> str:
        return normalize(text)[:120]

    def get(self, text: str) -> Optional[str]:
        k = self._key(text)
        if k in self.cache:
            self.cache.move_to_end(k)
            entry = self.cache[k]
            # Cache valid for 30 minutes
            if time.time() - entry["ts"] < 1800:
                return entry["value"]
        return None

    def set(self, text: str, value: str) -> None:
        k = self._key(text)
        self.cache[k] = {"value": value, "ts": time.time()}
        self.cache.move_to_end(k)
        if len(self.cache) > self.max_size:
            self.cache.popitem(last=False)

response_cache = LRUCache(max_size=200)

# ─── AI Providers ─────────────────────────────────────────────────────────────

def build_system_prompt(settings: Dict, user_message: str) -> str:
    name = settings.get("name", "User")
    city = settings.get("city", "")
    language = settings.get("language", "en")
    hour = time.localtime().tm_hour
    greeting = "Good morning" if hour < 12 else "Good afternoon" if hour < 17 else "Good evening"

    if language in ("hi", "hinglish"):
        lang_instruction = (
            "Respond in natural Hinglish — mix simple Hindi and English naturally. "
            "Keep it warm, short, and conversational. Use Roman script for Hindi words."
        )
    else:
        lang_instruction = "Respond in clear, friendly English. Keep it concise."

    return (
        f"You are AI Personal Assistant — a smart, warm, real-time voice assistant for {name}.\n"
        f"Current context: {greeting}, city: {city}\n"
        f"Language: {lang_instruction}\n"
        f"Rules:\n"
        f"- Be direct. Max 2-3 sentences. No markdown. Sound natural.\n"
        f"- Address user as '{name}'.\n"
        f"- NEVER repeat, echo, quote, or paraphrase what the user just said.\n"
        f"- If the user tells a story or narrates something, respond with a brief reaction and a follow-up question — do NOT retell the story.\n"
        f"- If you don't understand, say so simply and ask to repeat.\n"
        f"- Always give a FRESH response, not a copy of the input."
    )

async def stream_ollama(
    messages: List[Dict],
    system: str,
    model: str,
    base_url: str,
) -> AsyncGenerator[str, None]:
    payload = {
        "model": model,
        "messages": [{"role": "system", "content": system}] + messages,
        "stream": True,
        "options": {"num_predict": 300, "temperature": 0.7},
    }
    async with httpx.AsyncClient(timeout=30) as client:
        async with client.stream("POST", f"{base_url}/api/chat", json=payload) as resp:
            resp.raise_for_status()
            async for line in resp.aiter_lines():
                if not line.strip():
                    continue
                try:
                    chunk = json.loads(line)
                    token = chunk.get("message", {}).get("content", "")
                    if token:
                        yield token
                    if chunk.get("done"):
                        break
                except Exception:
                    continue

async def call_ollama_full(
    messages: List[Dict],
    system: str,
    model: str,
    base_url: str,
) -> str:
    payload = {
        "model": model,
        "messages": [{"role": "system", "content": system}] + messages,
        "stream": False,
        "options": {"num_predict": 300, "temperature": 0.7},
    }
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(f"{base_url}/api/chat", json=payload)
        resp.raise_for_status()
        data = resp.json()
        return data.get("message", {}).get("content", "") or data.get("response", "")

async def call_claude(
    messages: List[Dict],
    system: str,
    api_key: str,
    model: str,
) -> str:
    body = {
        "model": model or "claude-haiku-4-5-20251001",
        "max_tokens": 300,
        "system": system,
        "messages": [m for m in messages if m["role"] != "system"],
    }
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            "https://api.anthropic.com/v1/messages",
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json=body,
        )
        resp.raise_for_status()
        return resp.json()["content"][0]["text"]

async def call_openai(
    messages: List[Dict],
    system: str,
    api_key: str,
    model: str,
) -> str:
    all_msgs = [{"role": "system", "content": system}] + messages
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={"Authorization": f"Bearer {api_key}", "content-type": "application/json"},
            json={"model": model or "gpt-4o-mini", "max_tokens": 300, "messages": all_msgs},
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]

async def call_gemini(
    messages: List[Dict],
    system: str,
    api_key: str,
    model: str,
) -> str:
    contents = [{"role": "user" if m["role"] == "user" else "model", "parts": [{"text": m["content"]}]} for m in messages]
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {"maxOutputTokens": 300},
    }
    m = model or "gemini-1.5-flash"
    async with httpx.AsyncClient(timeout=30) as client:
        resp = await client.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent?key={api_key}",
            json=body,
        )
        resp.raise_for_status()
        return resp.json()["candidates"][0]["content"]["parts"][0]["text"]

# ─── Routes ───────────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health():
    rules = len(conversation_bank["rules"]) if conversation_bank else 0
    return {"status": "ok", "rules_loaded": rules, "cache_size": len(response_cache.cache)}

@app.post("/api/chat")
async def chat(request: Request):
    body = await request.json()
    user_message: str = body.get("message", "").strip()
    settings: Dict = body.get("settings", {})
    history: List[Dict] = body.get("history", [])
    user_name: str = settings.get("name", "User")

    if not user_message:
        return JSONResponse({"success": False, "error": "Empty message"}, status_code=400)

    # Truncate very long inputs (stories, narrations) — small models get confused with walls of text
    # Keep the first 200 chars which is enough context for any conversational response
    if len(user_message) > 200:
        user_message = user_message[:200] + "..."

    t0 = time.perf_counter()

    # ── 1. Instant keyword match ──────────────────────────────────────────────
    json_reply = find_json_reply(user_message, user_name)
    if json_reply:
        elapsed = round((time.perf_counter() - t0) * 1000, 1)
        print(f"[FastServer] JSON match in {elapsed}ms: {user_message[:40]!r}")
        return {"success": True, "message": json_reply, "source": "json", "latency_ms": elapsed}

    # ── 2. LRU cache ─────────────────────────────────────────────────────────
    cached = response_cache.get(user_message)
    if cached:
        elapsed = round((time.perf_counter() - t0) * 1000, 1)
        print(f"[FastServer] Cache hit in {elapsed}ms: {user_message[:40]!r}")
        return {"success": True, "message": cached, "source": "cache", "latency_ms": elapsed}

    # ── 3. AI inference ───────────────────────────────────────────────────────
    provider = settings.get("aiProvider", "ollama")
    api_key = settings.get("apiKey", "")
    model = settings.get("model", "")
    base_url = settings.get("ollamaBaseUrl", "http://localhost:11434")
    system = build_system_prompt(settings, user_message)

    # Build message list from recent history + current message
    msgs = []
    for m in history[-6:]:  # last 3 turns
        role = m.get("role", "user")
        if role in ("user", "assistant"):
            msgs.append({"role": role, "content": m.get("content", "")})
    msgs.append({"role": "user", "content": user_message})

    try:
        if provider == "ollama":
            response_text = await call_ollama_full(msgs, system, model or "qwen2.5:1.5b", base_url)
        elif provider == "claude":
            response_text = await call_claude(msgs, system, api_key, model)
        elif provider == "openai":
            response_text = await call_openai(msgs, system, api_key, model)
        elif provider == "gemini":
            response_text = await call_gemini(msgs, system, api_key, model)
        else:
            response_text = await call_ollama_full(msgs, system, model or "qwen2.5:1.5b", base_url)

        response_cache.set(user_message, response_text)
        elapsed = round((time.perf_counter() - t0) * 1000, 1)
        print(f"[FastServer] AI ({provider}) in {elapsed}ms: {user_message[:40]!r}")
        return {"success": True, "message": response_text, "source": "ai", "latency_ms": elapsed}

    except Exception as e:
        print(f"[FastServer] AI error: {e}")
        return JSONResponse(
            {"success": False, "error": str(e)},
            status_code=503,
        )

@app.post("/api/stream")
async def stream_chat(request: Request):
    """Streaming endpoint — returns Server-Sent Events for real-time display."""
    body = await request.json()
    user_message: str = body.get("message", "").strip()
    settings: Dict = body.get("settings", {})
    history: List[Dict] = body.get("history", [])
    user_name: str = settings.get("name", "User")

    if not user_message:
        return JSONResponse({"error": "Empty message"}, status_code=400)

    # 1. JSON match — instant (no stream needed)
    json_reply = find_json_reply(user_message, user_name)
    if json_reply:
        async def instant():
            yield f"data: {json.dumps({'token': json_reply, 'done': True, 'source': 'json'})}\n\n"
        return StreamingResponse(instant(), media_type="text/event-stream")

    # 2. Cache
    cached = response_cache.get(user_message)
    if cached:
        async def from_cache():
            yield f"data: {json.dumps({'token': cached, 'done': True, 'source': 'cache'})}\n\n"
        return StreamingResponse(from_cache(), media_type="text/event-stream")

    # 3. Ollama stream (only Ollama supports streaming here)
    provider = settings.get("aiProvider", "ollama")
    model = settings.get("model", "qwen2.5:1.5b")
    base_url = settings.get("ollamaBaseUrl", "http://localhost:11434")
    system = build_system_prompt(settings, user_message)

    msgs = []
    for m in history[-6:]:
        role = m.get("role", "user")
        if role in ("user", "assistant"):
            msgs.append({"role": role, "content": m.get("content", "")})
    msgs.append({"role": "user", "content": user_message})

    async def ollama_sse():
        full_text = []
        try:
            async for token in stream_ollama(msgs, system, model, base_url):
                full_text.append(token)
                yield f"data: {json.dumps({'token': token, 'done': False})}\n\n"
            complete = "".join(full_text)
            response_cache.set(user_message, complete)
            yield f"data: {json.dumps({'token': '', 'done': True, 'full': complete})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e), 'done': True})}\n\n"

    return StreamingResponse(ollama_sse(), media_type="text/event-stream")

@app.delete("/api/cache")
async def clear_cache():
    response_cache.cache.clear()
    return {"success": True, "message": "Cache cleared"}

@app.post("/api/generate")
async def generate(request: Request):
    """
    Direct AI generation — skips JSON keyword match entirely.
    Used for dynamic reminders and proactive check-ins so every message is unique.
    Still caches results to avoid calling Ollama twice for the same prompt.
    """
    body = await request.json()
    prompt: str = body.get("prompt", "").strip()
    settings: Dict = body.get("settings", {})

    if not prompt:
        return JSONResponse({"success": False, "error": "Empty prompt"}, status_code=400)

    t0 = time.perf_counter()

    # Cache check (so repeat reminders in same session reuse fast)
    cached = response_cache.get(prompt)
    if cached:
        elapsed = round((time.perf_counter() - t0) * 1000, 1)
        return {"success": True, "message": cached, "source": "cache", "latency_ms": elapsed}

    # Straight to AI — no JSON match
    provider = settings.get("aiProvider", "ollama")
    api_key = settings.get("apiKey", "")
    model = settings.get("model", "")
    base_url = settings.get("ollamaBaseUrl", "http://localhost:11434")

    system = (
        "You are a professional AI personal assistant. "
        "Generate exactly the message requested — concise, warm, professional. "
        "Output ONLY the final message text. No quotes, no labels, no explanation."
    )
    msgs = [{"role": "user", "content": prompt}]

    try:
        if provider == "ollama":
            text = await call_ollama_full(msgs, system, model or "qwen2.5:1.5b", base_url)
        elif provider == "claude":
            text = await call_claude(msgs, system, api_key, model)
        elif provider == "openai":
            text = await call_openai(msgs, system, api_key, model)
        elif provider == "gemini":
            text = await call_gemini(msgs, system, api_key, model)
        else:
            text = await call_ollama_full(msgs, system, model or "qwen2.5:1.5b", base_url)

        # Cache with short TTL — add timestamp so next call gets fresh message
        cache_key = f"{prompt}|{int(time.time() // 300)}"  # 5-min bucket
        response_cache.set(cache_key, text)

        elapsed = round((time.perf_counter() - t0) * 1000, 1)
        print(f"[FastServer] /generate ({provider}) in {elapsed}ms")
        return {"success": True, "message": text, "source": "ai", "latency_ms": elapsed}

    except Exception as e:
        print(f"[FastServer] /generate error: {e}")
        return JSONResponse({"success": False, "error": str(e)}, status_code=503)

# ─── Startup ──────────────────────────────────────────────────────────────────

import warnings
warnings.filterwarnings("ignore", category=DeprecationWarning)

@app.on_event("startup")
async def startup():
    global conversation_bank
    conversation_bank = load_conversation_bank()

if __name__ == "__main__":
    import uvicorn
    port = int(os.environ.get("PORT", 8765))
    print(f"\n{'='*50}")
    print(f"  AI Personal Assistant Fast Server")
    print(f"  Port: {port}")
    print(f"{'='*50}\n")
    uvicorn.run("main:app", host="127.0.0.1", port=port, reload=False, log_level="warning")
