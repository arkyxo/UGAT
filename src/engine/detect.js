import { CONCEPTS, KEYWORDS, PLACE_ALIASES } from "./lexicon.js";
import { iso } from "./format.js";

export const MIN_REPORTS = 3;
export const NEAR_METERS = 150;
export const CLOSE_METERS = 50;

export function conceptByKeywords(text) {
  const t = text.toLowerCase();
  for (const [key, words] of Object.entries(KEYWORDS)) if (words.some((w) => t.includes(w))) return key;
  return null;
}

export function placeByKeywords(text) {
  const t = text.toLowerCase();
  const hit = PLACE_ALIASES.find(([alias]) => t.includes(alias));
  if (hit) return hit[1];
  const m = text.match(/((?:[A-Z][a-z]+ (?:St\.?|Street|Ave\.?|Avenue|Blvd\.?|Boulevard|Rd\.?|Road)(?![a-z]))|(?:Sitio|Purok|Zone) \d+)/);
  return m ? m[1] : "Unknown";
}

const UNKNOWN = /^(unknown|unknown location|n\/?a|none|not specified|no location|wala|hindi alam|\?+|-+)$/i;
export const isUnknownPlace = (a) => a == null || !String(a).trim() || UNKNOWN.test(String(a).trim());

const ABBR = {
  st: "street", str: "street", street: "street", ave: "avenue", av: "avenue", avenue: "avenue",
  blvd: "boulevard", boulevard: "boulevard", rd: "road", road: "road", hwy: "highway", highway: "highway",
  brgy: "barangay", bgy: "barangay", barangay: "barangay", prk: "purok", purok: "purok",
  sto: "santo", sta: "santa", cor: "corner",
};
const FILLER = new Set(["near", "malapit", "sa", "ng", "na", "the", "at", "in", "on", "tapat", "harap", "may", "along", "beside", "tabi", "by", "of", "area", "corner", "and"]);
const ROAD = new Set(["street", "avenue", "boulevard", "road", "highway"]);
const ZONE = new Set(["purok", "sitio", "zone", "barangay"]);

export function placeTokens(a) {
  if (isUnknownPlace(a)) return [];
  return String(a).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
    .map((w) => (/^\d+$/.test(w) ? String(Number(w)) : ABBR[w] ?? w))
    .filter((w) => !FILLER.has(w));
}

export const normalizePlace = (a) => placeTokens(a).join(" ");

function editDistance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
  }
  return row[b.length];
}

const tolerance = (n) => (n >= 8 ? 2 : n >= 5 ? 1 : 0);
const split = (tokens) => ({
  nums: tokens.filter((w) => /^\d+$/.test(w)).sort().join(","),
  roads: tokens.filter((w) => ROAD.has(w)),
  zones: tokens.filter((w) => ZONE.has(w)),
  names: tokens.filter((w) => !/^\d+$/.test(w) && !ROAD.has(w) && !ZONE.has(w)),
});

const conflict = (x, y) => {
  const clash = (p, q) => p.length && q.length && !p.some((w) => q.includes(w));
  return x.nums !== y.nums || clash(x.roads, y.roads) || clash(x.zones, y.zones);
};
const sameKinds = (p, q) => p.length === q.length && p.every((w) => q.includes(w));

function ambiguous(short, known) {
  if (!known) return false;
  const s = short.join(" ");
  const wider = [...known.keys()].map((n) => n.split(" ")).filter((t) => t.join(" ") !== s && short.every((w) => t.includes(w)));
  return wider.some((t, i) => wider.slice(i + 1).some((u) => conflict(split(t), split(u))));
}

export function placeIndex(items) {
  const known = new Map();
  for (const r of items) {
    const n = normalizePlace(r.a);
    if (n) known.set(n, (known.get(n) ?? 0) + 1);
  }
  return known;
}

export function samePlace(a, b, known = null) {
  const ta = placeTokens(a), tb = placeTokens(b);
  if (!ta.length || !tb.length) return null;
  if (ta.join(" ") === tb.join(" ")) return { how: "same_name", detail: `same place name "${ta.join(" ")}"` };
  const x = split(ta), y = split(tb);
  if (conflict(x, y)) return null;
  const established = (t) => (known?.get(t.join(" ")) ?? 0) >= 2;
  if (x.names.length && x.names.length === y.names.length && sameKinds(x.roads, y.roads) && sameKinds(x.zones, y.zones) &&
    x.names.every((w, i) => editDistance(w, y.names[i]) <= Math.min(tolerance(w.length), tolerance(y.names[i].length)))) {
    if (x.names.join(" ") !== y.names.join(" ") && established(ta) && established(tb)) return null;
    return { how: "spelling", detail: `similar spelling "${ta.join(" ")}" and "${tb.join(" ")}"` };
  }
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const s = split(short);
  if ((s.names.length || s.nums) && short.every((w) => long.includes(w)) && !ambiguous(short, known)) {
    return { how: "partial", detail: `"${short.join(" ")}" is part of "${long.join(" ")}"` };
  }
  return null;
}

export function distanceMeters(p, q) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(q.lat - p.lat), dLng = rad(q.lng - p.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(p.lat)) * Math.cos(rad(q.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const coordsOf = (r) => {
  const lat = r.lat ?? r.gps?.lat, lng = r.lng ?? r.gps?.lng;
  if (lat == null || lng == null) return null;
  const p = { lat: Number(lat), lng: Number(lng) };
  return Number.isFinite(p.lat) && Number.isFinite(p.lng) ? p : null;
};

const STRONG = new Set(["anchor", "same_name", "gps_close"]);

function matchTo(anchor, r, known) {
  const named = samePlace(anchor.a, r.a, known);
  const p = coordsOf(anchor), q = coordsOf(r);
  if (!p || !q) return named;
  const m = Math.round(distanceMeters(p, q));
  if (m > NEAR_METERS) return null;
  const unnamed = isUnknownPlace(anchor.a) || isUnknownPlace(r.a);
  if (m <= CLOSE_METERS) {
    return named || unnamed
      ? { how: "gps_close", detail: `GPS ${m} m from report #${anchor.id}` }
      : { how: "gps_close_other_name", detail: `GPS ${m} m from report #${anchor.id}, but the place names differ` };
  }
  return named ? { how: "gps_near", detail: `GPS ${m} m from report #${anchor.id} and ${named.detail}` } : null;
}

function placeLabel(r) {
  if (!isUnknownPlace(r.a)) return r.a;
  const p = coordsOf(r);
  return `Near ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`;
}

function cluster(items, known) {
  const clusters = [];
  const unplaced = [];
  const unclassified = [];
  for (const r of [...items].sort((x, y) => x.date - y.date)) {
    if (!r.c) { unclassified.push(r); continue; }
    if (isUnknownPlace(r.a) && !coordsOf(r)) { unplaced.push(r); continue; }
    let best = null;
    for (const g of clusters) {
      if (g.c !== r.c) continue;
      const m = matchTo(g.reports[0], r, known);
      if (m && (!best || (STRONG.has(m.how) && !STRONG.has(best.m.how)))) best = { g, m };
    }
    if (best) {
      best.g.reports.push(r);
      best.g.matches.push({ id: r.id, ...best.m });
    } else {
      clusters.push({ c: r.c, a: placeLabel(r), reports: [r], matches: [{ id: r.id, how: "anchor", detail: "first report in this group" }] });
    }
  }
  return { clusters, unplaced, unclassified };
}

const HOW_LABEL = {
  anchor: "first report", same_name: "same place name", spelling: "similar spelling",
  partial: "partial place name", gps_close: `GPS within ${CLOSE_METERS} m`, gps_near: `GPS within ${NEAR_METERS} m and same place name`,
  gps_close_other_name: `GPS within ${CLOSE_METERS} m, different place name`,
};

function confidenceFor(n, returns, matches) {
  const weak = matches.filter((m) => !STRONG.has(m.how)).length;
  const reasons = [];
  if (weak) reasons.push(`${weak} of ${n} reports matched by a looser rule (spelling, partial name, or GPS ${CLOSE_METERS} to ${NEAR_METERS} m)`);
  else reasons.push(`All ${n} reports matched by exact place name or close GPS`);
  reasons.push(`Returned ${returns} time${returns === 1 ? "" : "s"} after resolution`);
  const level = weak === 0 && (returns >= 2 || n >= 4) ? "high" : weak / n <= 1 / 3 ? "medium" : "low";
  return { level, reasons };
}

function evidenceFor(g, returns, open) {
  const counts = {};
  for (const m of g.matches) if (m.how !== "anchor") counts[m.how] = (counts[m.how] ?? 0) + 1;
  const how = Object.entries(counts).map(([k, v]) => `${v} by ${HOW_LABEL[k]}`).join(", ") || "single report";
  const firstReturn = returns[0];
  const before = firstReturn && g.reports.find((p) => p.resolvedAt && p.resolvedAt < firstReturn.date && p.date < firstReturn.date);
  return [
    { rule: "Same problem category", passed: true, detail: `All ${g.reports.length} reports labelled ${CONCEPTS[g.c] ?? g.c}` },
    { rule: "Same location (known place or GPS)", passed: true, detail: `Matched to report #${g.reports[0].id}: ${how}` },
    { rule: `${MIN_REPORTS} or more reports`, passed: g.reports.length >= MIN_REPORTS, detail: `${g.reports.length} report${g.reports.length === 1 ? "" : "s"}` },
    {
      rule: "New report after an earlier one was resolved",
      passed: returns.length > 0,
      detail: before
        ? `#${firstReturn.id} on ${iso(firstReturn.date)} came after #${before.id} was resolved on ${iso(before.resolvedAt)}`
        : `None of the ${open.length} open report${open.length === 1 ? "" : "s"} followed a resolution`,
    },
  ];
}

export function detect(reports, labels = null) {
  const items = reports.map((r) => {
    const l = labels?.[r.id];
    return { ...r, c: l ? l.c : conceptByKeywords(r.text), a: l ? l.a : placeByKeywords(r.text) };
  });

  const { clusters, unplaced, unclassified } = cluster(items, placeIndex(items));
  const groups = new Map();
  const flagged = [];
  const watch = [];
  for (const g of clusters) {
    let key = `${g.c}|${g.a}`;
    for (let n = 2; groups.has(key); n++) key = `${g.c}|${g.a}#${n}`;
    groups.set(key, g.reports);
    const list = g.reports;
    const returns = list.filter((r, i) => list.slice(0, i).some((p) => p.resolvedAt && p.resolvedAt < r.date));
    const open = list.filter((r) => !r.resolvedAt);
    if (list.length < MIN_REPORTS) continue;
    const confidence = confidenceFor(list.length, returns.length, g.matches);
    const entry = {
      key, c: g.c, a: g.a, reports: list, returns, open, matches: g.matches,
      evidence: evidenceFor(g, returns, open), confidence,
    };
    if (returns.length >= 1) flagged.push({ ...entry, pattern: "returned_after_resolution", status: confidence.level === "low" ? "needs_review" : "candidate" });
    else watch.push({ ...entry, pattern: "repeated_unresolved", status: "watch" });
  }
  const rank = { high: 0, medium: 1, low: 2 };
  flagged.sort((x, y) => y.returns.length - x.returns.length || y.reports.length - x.reports.length || rank[x.confidence.level] - rank[y.confidence.level]);
  watch.sort((x, y) => y.reports.length - x.reports.length);
  return { items, groups, flagged, watch, unplaced, unclassified };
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
export const matchLabel = (how) => HOW_LABEL[how] ?? how;
