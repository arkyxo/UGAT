import express from "express";
import { callModel, BusyError } from "./llm.js";
import { explainPrompt, askPrompt, suggestPrompt } from "./prompts.js";
import { checkCitations } from "./aiSafety.js";
import { requirePermission as can } from "./permissions.js";
import { wrap } from "./http.js";

export const problemRoutes = express.Router();
const routes = problemRoutes;

const reportIds = (reports) => (Array.isArray(reports) ? reports.map((r) => Number(r?.id)).filter(Number.isFinite) : []);
const contextIds = (context) => [...String(context ?? "").matchAll(/(?:^|\n)#(\d+) \|/g)].map((m) => Number(m[1]))
  .concat([...String(context ?? "").matchAll(/\(ids ([\d, ]+)\)/g)].flatMap((m) => m[1].split(",").map(Number)));

async function grounded(prompt, tokens, ids, opts) {
  const text = String(await callModel(prompt, tokens) ?? "").trim();
  if (!text) throw new BusyError("empty AI reply");
  const check = checkCitations(text, ids, opts);
  return { text, label: "ai_suggestion", citations: check, verified: check.verified };
}

routes.post("/api/explain", can("ai:use"), wrap(async (body) => grounded(explainPrompt(body), 400, reportIds(body?.reports))));

routes.post("/api/ask", can("ai:use"), wrap(async (body) => grounded(askPrompt(body), 500, contextIds(body?.context), { requireCitation: false })));

routes.post("/api/suggest", can("ai:use"), wrap(async (body) => grounded(suggestPrompt(body), 400, reportIds(body?.reports))));
