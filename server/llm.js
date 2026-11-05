export class NoKeyError extends Error {}
export class BusyError extends Error {}
export class OllamaDownError extends Error {}
export class ModelMissingError extends Error {}
export class BadKeyError extends Error {}
export class TimeoutError2 extends Error {}
export class CreditsError extends Error {}

const OLLAMA_URL = () => process.env.OLLAMA_URL || "http://localhost:11434";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const transient = e instanceof BusyError || e.message === "fetch failed";
      if (!transient || i >= tries - 1) throw e;
      await sleep(1500 * 2 ** i);
    }
  }
}

export function provider() {
  const p = process.env.PROVIDER?.toLowerCase();
  if (p === "gemini" || p === "anthropic" || p === "ollama" || p === "openrouter") return p;
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENROUTER_API_KEY) return "openrouter";
  return "anthropic";
}

export const hasKey = () => {
  const p = provider();
  if (p === "ollama") return true;
  if (p === "gemini") return Boolean(process.env.GEMINI_API_KEY);
  if (p === "openrouter") return Boolean(process.env.OPENROUTER_API_KEY);
  return Boolean(process.env.ANTHROPIC_API_KEY);
};

export async function ollamaModels() {
  try {
    const res = await fetch(`${OLLAMA_URL()}/api/tags`);
    const data = await res.json();
    return (data.models ?? []).map((m) => m.name);
  } catch {
    return null;
  }
}

async function callAnthropic(prompt, maxTokens, image) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new NoKeyError("ANTHROPIC_API_KEY is not set");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: maxTokens,
      messages: [{ role: "user", content: image ? [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } }, { type: "text", text: prompt }] : prompt }],
    }),
  });
  if (res.status === 429 || res.status === 529) throw new BusyError(`Claude is busy (${res.status})`);
  if (!res.ok) throw new Error(`Claude API error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  return data.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
}

export const geminiModels = () =>
  (process.env.GEMINI_MODEL || "gemini-3.8-flash").split(",").map((m) => m.trim()).filter(Boolean);

async function callGemini(prompt, maxTokens, image) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new NoKeyError("GEMINI_API_KEY is not set");
  const models = geminiModels();
  let busy = false, missing = false;
  for (const model of models) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: image ? [{ inline_data: { mime_type: "image/jpeg", data: image } }, { text: prompt }] : [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: maxTokens * 3, temperature: 0.2 },
      }),
    });
    if (res.status === 429 || res.status === 503) { busy = true; console.error(`Gemini ${model} is busy (${res.status}), trying next`); continue; }
    if (res.status === 404) { missing = true; console.error(`Gemini ${model} not available: ${(await res.text()).slice(0, 160)}`); continue; }
    if (res.status === 401 || res.status === 403 || res.status === 400) {
      const body = await res.text();
      if (/API key|API_KEY|PERMISSION_DENIED/i.test(body)) throw new BadKeyError("Gemini rejected the API key");
      throw new Error(`Gemini API error ${res.status}: ${body.slice(0, 200)}`);
    }
    if (!res.ok) throw new Error(`Gemini API error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
    if (!text) throw new Error("Empty reply from Gemini");
    return text;
  }
  if (busy) throw new BusyError("Gemini is busy");
  if (missing) throw new ModelMissingError("No configured Gemini model is available");
  throw new Error("No Gemini model configured");
}

export async function geminiAvailable() {
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY || "" },
    });
    if (!res.ok) return { error: res.status };
    const data = await res.json();
    return (data.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes("generateContent")).map((m) => m.name.replace(/^models\//, ""));
  } catch {
    return null;
  }
}

async function callOllama(prompt, maxTokens, image) {
  const model = process.env.OLLAMA_MODEL;
  if (!model) throw new ModelMissingError("OLLAMA_MODEL is not set");
  let res;
  try {
    res = await fetch(`${OLLAMA_URL()}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(Number(process.env.OLLAMA_TIMEOUT_MS) || 240000),
      body: JSON.stringify({
        model,
        stream: false,
        keep_alive: "30m",
        messages: [{ role: "user", content: prompt, ...(image ? { images: [image] } : {}) }],
        options: { temperature: 0.2, num_predict: maxTokens, num_ctx: Number(process.env.OLLAMA_NUM_CTX) || 8192 },
      }),
    });
  } catch (e) {
    if (e.name === "TimeoutError") throw new TimeoutError2("The local model took too long");
    throw new OllamaDownError("Ollama is not reachable");
  }
  if (res.status === 404) throw new ModelMissingError(`Model "${model}" not found in Ollama`);
  if (!res.ok) throw new Error(`Ollama error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = (data.message?.content ?? "").trim();
  if (!text) throw new Error("Empty reply from Ollama");
  return text;
}

async function callOpenRouter(prompt, maxTokens, image, retried = false, think = false) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new NoKeyError("OPENROUTER_API_KEY is not set");
  const model = process.env.OPENROUTER_MODEL || "openrouter/auto";
  const free = /(:free|^openrouter\/free)$/.test(model);
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      models: [model, ...(process.env.OPENROUTER_FALLBACKS || "").split(",").map((m) => m.trim()).filter(Boolean)],
      messages: [{ role: "user", content: image ? [{ type: "text", text: prompt }, { type: "image_url", image_url: { url: `data:image/jpeg;base64,${image}` } }] : prompt }],
      temperature: 0.2,
      max_tokens: (free ? Math.max(maxTokens, 4000) : maxTokens) + (think ? 2000 : 0),
      reasoning: think ? { max_tokens: 2000 } : { enabled: false },
    }),
  });
  if (res.status === 401 || res.status === 403) throw new BadKeyError("OpenRouter rejected the API key");
  if (res.status === 429 || res.status >= 500) {
    const body = (await res.text()).slice(0, 200);
    console.error(`OpenRouter is busy (${res.status}): ${body}`);
    throw new BusyError(`OpenRouter is busy (${res.status}): ${body}`);
  }
  if (res.status === 402) {
    const body = await res.text();
    const afford = Number(body.match(/can only afford (\d+)/)?.[1]);
    if (!retried && afford >= 150 && afford < maxTokens) return callOpenRouter(prompt, afford - 50, image, true, think);
    throw new CreditsError(`OpenRouter credits are too low for this request. Add credits or set OPENROUTER_MODEL to a free model. ${body.slice(0, 160)}`);
  }
  if (res.status === 404 || res.status === 400) {
    const body = await res.text();
    if (!think && /reasoning is mandatory/i.test(body)) return callOpenRouter(prompt, maxTokens, image, retried, true);
    if (res.status === 404 || /model/i.test(body)) throw new ModelMissingError(`OpenRouter model "${process.env.OPENROUTER_MODEL || "openrouter/auto"}" is not available: ${body.slice(0, 160)}`);
    throw new Error(`OpenRouter API error ${res.status}: ${body.slice(0, 200)}`);
  }
  if (!res.ok) throw new Error(`OpenRouter API error ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = (data.choices?.[0]?.message?.content ?? "").trim();
  if (!text) throw new BusyError(`Empty reply from OpenRouter (${data.model ?? model}, ${data.choices?.[0]?.finish_reason ?? "no finish reason"})`);
  return text;
}

const CALLS = { gemini: callGemini, ollama: callOllama, anthropic: callAnthropic, openrouter: callOpenRouter };

export function callModel(prompt, maxTokens = 600) {
  const call = CALLS[provider()];
  return withRetry(() => call(prompt, maxTokens));
}

export function callVision(prompt, jpegBase64, maxTokens = 300) {
  const call = CALLS[provider()];
  return withRetry(() => call(prompt, maxTokens, jpegBase64));
}

export function parseJsonArray(text) {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start < 0 || end < 0) throw new Error("No JSON array in reply");
  return JSON.parse(text.slice(start, end + 1));
}

export function parseLabels(text) {
  try {
    return parseJsonArray(text);
  } catch {
    return text.split("\n").map((l) => l.trim().split("|").map((x) => x.trim())).filter((p) => p.length >= 3 && /^\d+$/.test(p[0]))
      .map((p) => ({ id: Number(p[0]), c: p[1].toLowerCase(), a: p.slice(2).join("|") }));
  }
}
