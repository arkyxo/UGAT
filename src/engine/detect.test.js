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

const at = (id, m, day, resolvedDays, c, a, extra = {}) => {
  const date = d(m, day);
  return { id, date, resolvedAt: resolvedDays ? new Date(date.getTime() + resolvedDays * 864e5) : null, text: "report", ...extra, _l: { c, a } };
};
const run = (rows) => detect(rows, Object.fromEntries(rows.map((r) => [r.id, r._l])));
const recurring = (c, places, extra = []) =>
  places.map((a, i) => at(i + 1, 1 + i * 2, 5, i < places.length - 1 ? 3 : null, c, a, extra[i] ?? {}));

describe("unknown locations", () => {
  it("never groups reports whose location is unknown", () => {
    const r = recurring("flood", ["Unknown", "Unknown", "Unknown", "Unknown"]);
    const out = run(r);
    expect(out.flagged).toHaveLength(0);
    expect(out.unplaced).toHaveLength(4);
  });
  it("treats blank, n/a and Filipino placeholders as unknown", () => {
    const out = run(recurring("flood", ["", "N/A", "wala", "hindi alam"]));
    expect(out.flagged).toHaveLength(0);
    expect(out.unplaced).toHaveLength(4);
  });
  it("groups unknown-location reports only when their GPS points are close", () => {
    const near = [{ lat: 14.0889, lng: 121.0998 }, { lat: 14.0890, lng: 121.0999 }, { lat: 14.0891, lng: 121.0997 }];
    const out = run(recurring("flood", ["Unknown", "Unknown", "Unknown"], near));
    expect(out.flagged).toHaveLength(1);
    expect(out.flagged[0].matches.slice(1).every((m) => m.how === "gps_close")).toBe(true);
  });
});

describe("false positives: similar but unrelated reports stay separate", () => {
  it("keeps the same problem at different places apart", () => {
    expect(run(recurring("flood", ["Mabini St.", "Rizal Ave.", "Luna St."])).flagged).toHaveLength(0);
  });
  it("keeps different problems at the same place apart", () => {
    const r = [at(1, 1, 5, 3, "flood", "Mabini St."), at(2, 3, 5, 3, "pothole", "Mabini St."), at(3, 5, 5, null, "garbage", "Mabini St.")];
    expect(run(r).flagged).toHaveLength(0);
  });
  it("does not merge numbered areas that differ by one digit", () => {
    expect(run(recurring("drain", ["Sitio 1", "Sitio 10", "Sitio 11"])).flagged).toHaveLength(0);
    expect(run(recurring("drain", ["Purok 5", "Purok 6", "Purok 5"])).flagged).toHaveLength(0);
  });
  it("does not merge a street with an avenue of the same name", () => {
    expect(run(recurring("light", ["Rizal St.", "Rizal Ave.", "Rizal St."])).flagged).toHaveLength(0);
  });
  it("does not merge reports with GPS more than 150 m apart even if the name matches", () => {
    const far = [{ lat: 14.0800, lng: 121.0900 }, { lat: 14.0900, lng: 121.1000 }, { lat: 14.0950, lng: 121.1050 }];
    expect(run(recurring("flood", ["Mabini St.", "Mabini St.", "Mabini St."], far)).flagged).toHaveLength(0);
  });
  it("does not group reports with no problem category", () => {
    const out = run(recurring(null, ["Mabini St.", "Mabini St.", "Mabini St."]));
    expect(out.flagged).toHaveLength(0);
    expect(out.unclassified).toHaveLength(3);
  });
});

describe("false negatives: the same place written differently still matches", () => {
  it("normalizes abbreviations, case and punctuation", () => {
    const out = run(recurring("flood", ["Sampaguita St.", "sampaguita street", "SAMPAGUITA ST"]));
    expect(out.flagged).toHaveLength(1);
    expect(out.flagged[0].matches.slice(1).every((m) => m.how === "same_name")).toBe(true);
  });
  it("tolerates small spelling mistakes and marks them as looser matches", () => {
    const out = run(recurring("flood", ["Sampaguita St.", "Sampagita St.", "Sampaguita Street", "Sampaguitta St."]));
    expect(out.flagged).toHaveLength(1);
    expect(out.flagged[0].matches.filter((m) => m.how === "spelling")).toHaveLength(2);
  });
  it("matches a short name to a longer description of the same place", () => {
    const out = run(recurring("garbage", ["Purok 5 by barangay hall", "Purok 5", "Prk. 5 brgy hall"]));
    expect(out.flagged).toHaveLength(1);
  });
  it("matches leading zeros in numbered areas", () => {
    expect(run(recurring("drain", ["Sitio 7", "Sitio 07", "sitio 7"])).flagged).toHaveLength(1);
  });
});

describe("matching criteria and confidence", () => {
  it("requires at least three matching reports", () => {
    expect(run(recurring("flood", ["Mabini St.", "Mabini St."])).flagged).toHaveLength(0);
  });
  it("rates exact matches with repeated returns as high confidence", () => {
    const f = run(recurring("flood", ["Mabini St.", "Mabini St.", "Mabini St.", "Mabini St."])).flagged[0];
    expect(f.confidence.level).toBe("high");
    expect(f.status).toBe("candidate");
  });
  it("sends groups held together by loose matches to human review", () => {
    const f = run(recurring("flood", ["Sampaguita St.", "Sampagita St.", "Sampaguitta St."])).flagged[0];
    expect(f.confidence.level).toBe("low");
    expect(f.status).toBe("needs_review");
  });
});

describe("returning versus unresolved complaints", () => {
  it("lists repeated complaints that were never resolved separately from recurring problems", () => {
    const r = [at(1, 1, 5, null, "flood", "Mabini St."), at(2, 2, 5, null, "flood", "Mabini St."), at(3, 3, 5, null, "flood", "Mabini St.")];
    const out = run(r);
    expect(out.flagged).toHaveLength(0);
    expect(out.watch).toHaveLength(1);
    expect(out.watch[0].pattern).toBe("repeated_unresolved");
  });
  it("does not count a report filed before the resolution date as a return", () => {
    const r = [at(1, 1, 5, 30, "flood", "Mabini St."), at(2, 1, 10, null, "flood", "Mabini St."), at(3, 1, 20, null, "flood", "Mabini St.")];
    const out = run(r);
    expect(out.flagged).toHaveLength(0);
    expect(out.watch).toHaveLength(1);
  });
  it("separates returns from still-open reports in a flagged problem", () => {
    const f = run(recurring("flood", ["Mabini St.", "Mabini St.", "Mabini St."])).flagged[0];
    expect(f.pattern).toBe("returned_after_resolution");
    expect(f.returns.map((r) => r.id)).toEqual([2, 3]);
    expect(f.open.map((r) => r.id)).toEqual([3]);
  });
});

describe("evidence trail", () => {
  it("explains every rule and how each report was matched", () => {
    const f = run(recurring("flood", ["Mabini St.", "mabini street", "Mabini St."])).flagged[0];
    expect(f.evidence.every((e) => e.passed && e.detail)).toBe(true);
    expect(f.evidence.find((e) => /resolved/.test(e.rule)).detail).toMatch(/#2 on 2026-03-05 came after #1 was resolved on 2026-01-08/);
    expect(f.matches.map((m) => m.id)).toEqual(f.reports.map((r) => r.id));
    expect(f.matches.every((m) => m.how && m.detail)).toBe(true);
  });
  it("gives every demo flag high or medium confidence", () => {
    expect(detect(reports).flagged.every((f) => f.confidence.level !== "low")).toBe(true);
  });
});

describe("nearby but different places stay separate", () => {
  const names = (f) => new Set(f.reports.map((r) => r.a));
  it("keeps two established places with similar spellings apart", () => {
    const r = [1, 2, 3, 4, 5, 6].map((i) => at(i, i, 5, i < 5 ? 3 : null, "garbage", i % 2 ? "Purok Rosal" : "Purok Rosas"));
    const out = run(r);
    expect([...out.flagged, ...out.watch].every((f) => names(f).size === 1)).toBe(true);
  });
  it("still merges a one-off typo into an established place", () => {
    const out = run(recurring("garbage", ["Purok Rosal", "Purok Rosas", "Purok Rosal"]));
    expect(out.flagged).toHaveLength(1);
    expect(out.flagged[0].matches[1].how).toBe("spelling");
  });
  it("does not attach a bare name to one of two different roads that share it", () => {
    expect(run(recurring("light", ["Rizal", "Rizal St.", "Rizal Ave.", "Rizal St.", "Rizal Ave."])).flagged).toHaveLength(0);
  });
  it("attaches a bare name when only one road has that name", () => {
    const out = run(recurring("light", ["Rizal St.", "Rizal", "Rizal St."]));
    expect(out.flagged).toHaveLength(1);
    expect(out.flagged[0].matches[1].how).toBe("partial");
  });
});

describe("GPS in densely populated areas", () => {
  const step = (n) => ({ lat: 14.0889 + n * 0.0009, lng: 121.0998 });
  it("does not merge different streets about 100 m apart", () => {
    expect(run(recurring("garbage", ["Mabini St.", "Luna St.", "Burgos St."], [step(0), step(1), step(-1)])).flagged).toHaveLength(0);
  });
  it("does not merge unnamed reports about 100 m apart", () => {
    expect(run(recurring("garbage", ["Unknown", "Unknown", "Unknown"], [step(0), step(1), step(-1)])).flagged).toHaveLength(0);
  });
  it("uses the 150 m rule only when the place name also agrees", () => {
    const out = run(recurring("garbage", ["Mabini St.", "Mabini St.", "Mabini St."], [step(0), step(1), step(-1)]));
    expect(out.flagged).toHaveLength(1);
    expect(out.flagged[0].matches.slice(1).every((m) => m.how === "gps_near")).toBe(true);
  });
  it("marks a close GPS match with a different place name as a looser match", () => {
    const close = [{ lat: 14.0889, lng: 121.0998 }, { lat: 14.0890, lng: 121.0998 }, { lat: 14.0889, lng: 121.0999 }];
    const f = run(recurring("flood", ["Mabini St.", "Rizal Ave.", "Mabini St."], close)).flagged[0];
    expect(f.matches[1].how).toBe("gps_close_other_name");
    expect(f.confidence.level).not.toBe("high");
  });
});
