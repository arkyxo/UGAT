import { describe, it, expect } from "vitest";
import { inboxToDataset } from "./client.js";

describe("inboxToDataset", () => {
  it("keeps only reports the LGU confirmed", () => {
    const items = [
      { id: 1, date: "2026-11-01T01:00:00Z", text: "baha sa mabini", c: "flood", a: "Mabini", via: "ai", confirmedAt: "2026-11-01T02:00:00Z" },
      { id: 2, date: "2026-11-01T03:00:00Z", text: "test lang", c: "flood", a: "Mabini", via: "ai", confirmedAt: null },
    ];
    const { reports, labels } = inboxToDataset(items);
    expect(reports.map((r) => r.text)).toEqual(["baha sa mabini"]);
    expect(labels[1]).toEqual({ c: "flood", a: "Mabini" });
  });
});
