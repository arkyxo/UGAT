import { callModel, hasKey } from "./llm.js";
import { intakePrompt } from "./prompts.js";
import { CONCEPTS } from "../src/engine/lexicon.js";
import { conceptByKeywords, placeByKeywords } from "../src/engine/detect.js";
import { priorityByKeywords, PRIORITIES } from "../src/engine/priority.js";
import { addItem, updateItem } from "./store.js";

const CATEGORIES = Object.entries(CONCEPTS).map(([k, v]) => `${k} = ${v}`).join("; ");

export function parseIntake(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("No JSON object in reply");
  const o = JSON.parse(text.slice(start, end + 1));
  const c = CONCEPTS[o.c] ? o.c : conceptByKeywords(String(o.c ?? ""));
  const real = String(o.real ?? "").toLowerCase();
  return {
    c,
    a: typeof o.a === "string" && o.a.trim() ? o.a.trim() : "Unknown",
    priority: PRIORITIES.includes(String(o.priority).toLowerCase()) ? String(o.priority).toLowerCase() : "medium",
    reason: typeof o.reason === "string" ? o.reason.slice(0, 120) : "",
    real: ["yes", "no", "unclear"].includes(real) ? real : null,
    realReason: typeof o.realReason === "string" ? o.realReason.slice(0, 120) : "",
  };
}

const byKeywords = (text) => {
  const c = conceptByKeywords(text);
  return { c, a: placeByKeywords(text), priority: priorityByKeywords(text, c), reason: "keyword match", real: null, realReason: "", via: "keywords" };
};

export async function classifyReport(text) {
  if (hasKey()) {
    try {
      return { ...parseIntake(await callModel(intakePrompt(CATEGORIES, text), 200)), via: "ai" };
    } catch (e) {
      console.error(`Intake classification fell back to keywords: ${e.message}`);
    }
  }
  return byKeywords(text);
}

const withLocation = (text, location) => (location ? `Location: ${location}\nReport: ${text}` : text);
const placeFor = (cls, location) => (cls.a === "Unknown" && location ? location : cls.a);

export function ingestQuick({ text, from = null, location = null, source = "telegram" }) {
  const cls = byKeywords(withLocation(text, location));
  return addItem({ date: new Date().toISOString(), text, from, location, source, ...cls, a: location || cls.a, via: hasKey() ? "pending" : "keywords" });
}

export async function refineReport(item) {
  if (!hasKey()) return item;
  const cls = await classifyReport(withLocation(item.text, item.location));
  return updateItem(item.id, { ...cls, a: placeFor(cls, item.location) });
}

export async function ingestReport({ text, from = null, location = null, source = "api" }) {
  const cls = await classifyReport(withLocation(text, location));
  return addItem({ date: new Date().toISOString(), text, from, location, source, ...cls, a: placeFor(cls, location) });
}
