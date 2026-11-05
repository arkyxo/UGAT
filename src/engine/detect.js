import { CONCEPTS, KEYWORDS, PLACE_ALIASES } from "./lexicon.js";

export const MIN_REPORTS = 3;

export function conceptByKeywords(text) {
  const t = text.toLowerCase();
  for (const [key, words] of Object.entries(KEYWORDS)) if (words.some((w) => t.includes(w))) return key;
  return null;
}

export function placeByKeywords(text) {
  const t = text.toLowerCase();
  const hit = PLACE_ALIASES.find(([alias]) => t.includes(alias));
  if (hit) return hit[1];
  const m = text.match(/((?:[A-Z][a-z]+ (?:St\.|Ave\.))|Sitio \d+)/);
  return m ? m[1] : "Unknown";
}

export function detect(reports, labels = null) {
  const items = reports.map((r) => {
    const l = labels?.[r.id];
    return { ...r, c: l ? l.c : conceptByKeywords(r.text), a: l ? l.a : placeByKeywords(r.text) };
  });

  const groups = new Map();
  for (const r of items) {
    const key = `${r.c}|${r.a}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }

  const flagged = [];
  for (const [key, list] of groups) {
    const g = [...list].sort((a, b) => a.date - b.date);
    const returns = g.filter((r, i) => g.slice(0, i).some((p) => p.resolvedAt && p.resolvedAt < r.date));
    if (g[0].c && g.length >= MIN_REPORTS && returns.length >= 1) {
      flagged.push({ key, c: g[0].c, a: g[0].a, reports: g, returns });
    }
  }
  flagged.sort((x, y) => y.returns.length - x.returns.length || y.reports.length - x.reports.length);
  return { items, groups, flagged };
}

export function score(flagged, plantedProblems) {
  const truePositives = flagged.filter((f) => f.reports.every((r) => r.planted)).length;
  const falseAlarms = flagged.length - truePositives;
  return {
    flagged: flagged.length,
    found: truePositives,
    falseAlarms,
    precision: flagged.length ? truePositives / flagged.length : 0,
    recall: truePositives / plantedProblems,
  };
}

export const problemName = (key) => CONCEPTS[key] ?? "Unknown";
