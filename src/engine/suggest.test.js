import { describe, it, expect } from "vitest";
import { suggestFor, splitSteps } from "./suggest.js";
import { CONCEPTS } from "./lexicon.js";

describe("suggestFor", () => {
  it("has a suggestion for every known problem type", () => {
    for (const c of Object.keys(CONCEPTS)) {
      const s = suggestFor(c, "Mabini St.");
      expect(s).toContain("Mabini St.");
      expect(s.length).toBeGreaterThan(40);
    }
  });

  it("falls back to a generic suggestion for unknown types", () => {
    expect(suggestFor("unknown-type", "Plaza")).toContain("Plaza");
  });
});

describe("splitSteps", () => {
  it("does not split after a street abbreviation", () => {
    const steps = splitSteps(suggestFor("flood", "Mabini St. near public market"));
    expect(steps).toHaveLength(2);
    expect(steps[0]).toBe("Declog and inspect the drainage serving Mabini St. near public market.");
  });
  it("keeps other place abbreviations inside one step", () => {
    expect(splitSteps("Inspect Rizal Ave. and Brgy. Hall. Then report back.")).toEqual(["Inspect Rizal Ave. and Brgy. Hall.", "Then report back."]);
  });
  it("still splits normal sentences", () => {
    expect(splitSteps("Clear the drain. Check the culvert! Is it silted? Schedule a visit.")).toHaveLength(4);
  });
});
