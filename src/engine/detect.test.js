import { describe, it, expect } from "vitest";
import { detect, score } from "./detect.js";
import { reports, PLANTED_PROBLEMS } from "../data/reports.js";

const d = (m, day) => new Date(2026, m - 1, day);
const mk = (id, date, resolvedAt, text = "Baha sa Mabini") => ({ id, date, resolvedAt, text, planted: true });

describe("return-after-resolution rule", () => {
  it("flags a problem that comes back after being resolved", () => {
    const r = [mk(1, d(1, 1), d(1, 4)), mk(2, d(3, 1), d(3, 4)), mk(3, d(6, 1), null)];
    expect(detect(r).flagged).toHaveLength(1);
  });
  it("does not flag many reports that never followed a resolution", () => {
    const r = [mk(1, d(1, 1), null), mk(2, d(1, 2), null), mk(3, d(1, 3), null)];
    expect(detect(r).flagged).toHaveLength(0);
  });
  it("does not flag fewer than three reports", () => {
    const r = [mk(1, d(1, 1), d(1, 4)), mk(2, d(3, 1), null)];
    expect(detect(r).flagged).toHaveLength(0);
  });
});

describe("demo dataset", () => {
  const { flagged, groups } = detect(reports);
  it("finds all planted problems with no false alarms", () => {
    const s = score(flagged, PLANTED_PROBLEMS);
    expect(s.found).toBe(PLANTED_PROBLEMS);
    expect(s.falseAlarms).toBe(0);
  });
  it("does not flag the busy Poblacion decoy", () => {
    const pob = [...groups.entries()].filter(([k]) => /Aguinaldo|Bonifacio|Luna|Burgos|Jacinto/.test(k));
    expect(pob.every(([k]) => !flagged.some((f) => f.key === k))).toBe(true);
  });
  it("accepts external labels (for example from Claude) in place of keywords", () => {
    const labels = Object.fromEntries(reports.map((r) => [r.id, { c: "flood", a: "Everywhere" }]));
    const { flagged } = detect(reports, labels);
    expect(flagged).toHaveLength(1);
    expect(flagged[0].reports).toHaveLength(reports.length);
  });
});
