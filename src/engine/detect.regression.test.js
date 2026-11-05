import { describe, it, expect } from "vitest";
import fs from "fs";
import { detect } from "./detect.js";
import { reports } from "../data/reports.js";
import { validate, toReports } from "../data/importCsv.js";

const GOLDEN = new URL("./detect.golden.json", import.meta.url);
const ids = (list) => list.map((r) => r.id);
const day = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ?? null);

const entry = (e) => ({
  key: e.key, c: e.c, a: e.a, pattern: e.pattern, status: e.status,
  reports: ids(e.reports), returns: ids(e.returns), open: ids(e.open),
  matches: e.matches, evidence: e.evidence, confidence: e.confidence,
});

function summary(list, labels) {
  const out = detect(list, labels);
  return {
    items: out.items.map((r) => [r.id, r.c ?? null, r.a ?? null, day(r.date), day(r.resolvedAt)]),
    groups: [...out.groups.entries()].map(([k, v]) => [k, ids(v)]),
    flagged: out.flagged.map(entry),
    watch: out.watch.map(entry),
    unplaced: ids(out.unplaced),
    unclassified: ids(out.unclassified),
  };
}

const csv = (f) => toReports(validate(fs.readFileSync(new URL(`../data/fixtures/${f}`, import.meta.url), "utf8")).accepted);

const CASES = {
  demo: () => summary(reports),
  demo_with_labels: () => summary(reports, Object.fromEntries(reports.map((r) => [r.id, { c: r.id % 3 ? "flood" : "garbage", a: r.id % 2 ? "Mabini St." : "Unknown" }]))),
  csv_demo: () => summary(csv("ugat_demo_reports.csv")),
  csv_validation: () => summary(csv("ugat_demo_validation_test.csv")),
  csv_template: () => summary(csv("ugat_template_format.csv")),
};

const actual = () => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(CASES).map(([k, f]) => [k, f()]))));

if (process.env.UGAT_WRITE_GOLDEN) fs.writeFileSync(GOLDEN, JSON.stringify(actual(), null, 1) + "\n");

describe("detection output regression", () => {
  const golden = JSON.parse(fs.readFileSync(GOLDEN, "utf8"));
  const now = actual();
  it.each(Object.keys(CASES))("matches the saved detection output for %s", (name) => {
    expect(now[name]).toEqual(golden[name]);
  });
  it("covers flagged, watch-list and unplaced results", () => {
    const all = Object.values(golden);
    expect(all.some((c) => c.flagged.length)).toBe(true);
    expect(all.some((c) => c.watch.length)).toBe(true);
    expect(all.reduce((n, c) => n + c.items.length, 0)).toBeGreaterThan(100);
  });
});
