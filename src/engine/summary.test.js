import { describe, it, expect } from "vitest";
import { summaryFor } from "./summary.js";

const d = (m, day) => new Date(2026, m - 1, day);
const flag = {
  key: "flood|Mabini", c: "flood", a: "Mabini",
  reports: [
    { id: 1, date: d(1, 5), resolvedAt: d(1, 9), text: "Baha sa Mabini" },
    { id: 2, date: d(3, 2), resolvedAt: null, text: "Flood again" },
  ],
  returns: [{ id: 2, date: d(3, 2) }],
};

describe("evidence summary", () => {
  const s = summaryFor(flag);
  it("names the problem and place", () => {
    expect(s).toContain("Flooding");
    expect(s).toContain("Mabini");
  });
  it("lists every report with id, date and status", () => {
    expect(s).toContain("#1 | 2026-01-05 | Baha sa Mabini | resolved 2026-01-09");
    expect(s).toContain("#2 | 2026-03-02 | Flood again | not resolved");
  });
  it("counts the return after resolution", () => {
    expect(s).toContain("Came back after a fix:** 1 report filed after an earlier one was marked resolved");
  });
  it("carries a review disclaimer", () => {
    expect(s).toMatch(/staff review/i);
  });
});
