import { NoKeyError, BusyError, OllamaDownError, ModelMissingError, BadKeyError, TimeoutError2, CreditsError } from "./llm.js";

export const limit = (max, windowMs) => {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    let b = hits.get(req.ip);
    if (!b || now > b.reset) { b = { n: 0, reset: now + windowMs }; hits.set(req.ip, b); }
    if (++b.n > max) return res.status(429).json({ error: "too_many_requests", retryAfterSec: Math.ceil((b.reset - now) / 1000) });
    next();
  };
};

export const wrap = (fn) => async (req, res) => {
  try {
    res.json(await fn(req.body));
  } catch (e) {
    if (e instanceof NoKeyError) return res.status(503).json({ error: "no_api_key" });
    if (e instanceof BadKeyError) return res.status(503).json({ error: "bad_key" });
    if (e instanceof TimeoutError2) return res.status(503).json({ error: "model_timeout" });
    if (e instanceof OllamaDownError) return res.status(503).json({ error: "ollama_down" });
    if (e instanceof ModelMissingError) return res.status(503).json({ error: "model_missing" });
    if (e instanceof BusyError) return res.status(503).json({ error: "model_busy" });
    if (e instanceof CreditsError) { console.error(e.message); return res.status(503).json({ error: "no_credits" }); }
    console.error(e.message);
    res.status(500).json({ error: "model_failed", detail: e.message });
  }
};
