const REQUIRED = ["date", "text"];

const ALIASES = {
  date: ["date", "created", "created_at", "createdat", "timestamp", "reported", "reported_at", "when", "day"],
  text: ["text", "message", "report", "details", "description", "complaint", "complain/report", "complain_report", "body", "content"],
  resolved: ["resolved", "resolved_at", "resolvedat", "resolved_date", "status_date", "closed", "closed_at", "done", "fixed", "fixed_at"],
};

const RESOLVED_WORDS = /resolved|done|closed|fixed|completed/i;

const norm = (h) => String(h ?? "").trim().toLowerCase().replace(/[\s\-]+/g, "_");
const colIndex = (header, field) => {
  for (const alias of ALIASES[field]) {
    const i = header.indexOf(alias);
    if (i >= 0) return i;
  }
  return -1;
};

function sniffDelim(text) {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const tally = (c) => (first.match(new RegExp(c === "\t" ? "\t" : `\\${c}`, "g")) ?? []).length;
  const best = [["\t", tally("\t")], [",", tally(",")], [";", tally(";")]].sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ",";
}

export function parseDelimited(text, delim) {
  text = text.replace(/^\uFEFF/, "");
  delim = delim ?? sniffDelim(text);
  const rows = [];
  let cur = [], val = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { val += '"'; i++; } else q = false;
      } else val += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { cur.push(val); val = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      cur.push(val); val = "";
      if (cur.some((c) => c.trim() !== "")) rows.push(cur);
      cur = [];
    } else val += ch;
  }
  cur.push(val);
  if (cur.some((c) => c.trim() !== "")) rows.push(cur);
  return rows;
}

export const parseCsv = (text) => parseDelimited(text, ",");

export function validateRows(rows) {
  if (rows.length < 2) return { error: "No data rows found." };
  const header = rows[0].map(norm);
  const missing = REQUIRED.filter((c) => colIndex(header, c) < 0);
  if (missing.length) return { error: `Missing required column(s): ${missing.join(", ")}.` };
  const di = colIndex(header, "date"), ti = colIndex(header, "text"), ri = colIndex(header, "resolved"), si = header.indexOf("status");
  const accepted = [], rejected = [];
  rows.slice(1).forEach((cells, i) => {
    const row = i + 2;
    const date = String(cells[di] ?? "").trim(), txt = String(cells[ti] ?? "").trim();
    let res = ri >= 0 ? String(cells[ri] ?? "").trim() : "";
    if (res && si >= 0 && header[ri] === "status_date" && !RESOLVED_WORDS.test(String(cells[si] ?? ""))) res = "";
    if (!txt && !date) return;
    if (!txt) return rejected.push({ row, reason: "empty text" });
    if (!date || isNaN(Date.parse(date))) return rejected.push({ row, reason: `unreadable date "${date || ""}"` });
    if (res && isNaN(Date.parse(res))) return rejected.push({ row, reason: `unreadable resolved date "${res}"` });
    accepted.push({ row, date, text: txt, resolved: res || null });
  });
  return { accepted, rejected };
}

export function validate(text) {
  return validateRows(parseDelimited(text));
}

export function validateJson(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { error: "This JSON file could not be parsed." };
  }
  const list = Array.isArray(data)
    ? data
    : ["reports", "items", "data", "rows"].map((k) => data?.[k]).find(Array.isArray);
  if (!list) return { error: "JSON parsed, but no list of reports was found (expected an array or a reports/items/data key)." };
  const rejectedObjects = [];
  const rows = list.map((o, i) => {
    if (o && typeof o === "object") {
      const byAlias = {};
      for (const [k, v] of Object.entries(o)) byAlias[norm(k)] = v;
      const get = (f) => { const a = ALIASES[f].find((x) => byAlias[x] != null); return a ? String(byAlias[a]) : ""; };
      return [get("date"), get("text"), get("resolved")];
    }
    rejectedObjects.push(i + 1);
    return null;
  });
  const kept = rows.filter(Boolean);
  const out = validateRows([["date", "text", "resolved"], ...kept]);
  if (out.error) return out;
  out.rejected.push(...rejectedObjects.map((i) => ({ row: `item ${i}`, reason: "not an object" })));
  return out;
}

export function validateSheet(aoa) {
  const rows = aoa.map((r) => r.map((c) => (c == null ? "" : String(c))));
  return validateRows(rows);
}

function parseDay(s) {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(Date.parse(s));
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function toReports(accepted) {
  return accepted
    .map((r) => ({ date: parseDay(r.date), text: r.text, resolvedAt: r.resolved ? parseDay(r.resolved) : null }))
    .sort((a, b) => a.date - b.date)
    .map((r, i) => ({ id: i + 1, ...r }));
}

export function rangeOf(reports) {
  const times = reports.flatMap((r) => [r.date, r.resolvedAt].filter(Boolean)).map((d) => d.getTime());
  const lo = new Date(Math.min(...times)), hi = new Date(Math.max(...times));
  const start = new Date(lo.getFullYear(), lo.getMonth(), 1);
  const end = new Date(hi.getFullYear(), hi.getMonth() + 1, 1);
  return { start, end };
}
