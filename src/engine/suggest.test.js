import { describe, it, expect } from "vitest";
import { suggestFor } from "./suggest.js";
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
