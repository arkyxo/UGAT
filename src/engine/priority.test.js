import { describe, it, expect } from "vitest";
import { priorityByKeywords } from "./priority.js";

describe("priorityByKeywords", () => {
  it("flags danger words as high", () => {
    expect(priorityByKeywords("Baha hanggang tuhod sa Mabini, hindi makadaan ang sasakyan", "flood")).toBe("high");
    expect(priorityByKeywords("live wire nakabitin sa poste malapit sa covered court", "light")).toBe("high");
    expect(priorityByKeywords("Fire near the market, emergency!", "other")).toBe("high");
  });

  it("defaults a recognised problem to medium", () => {
    expect(priorityByKeywords("May lubak sa Quezon Blvd.", "pothole")).toBe("medium");
    expect(priorityByKeywords("Patay ang ilaw sa Rizal Ave.", "light")).toBe("medium");
  });

  it("marks questions and non-reports low", () => {
    expect(priorityByKeywords("Tanong lang, anong oras ang hakot ng basura?", null)).toBe("low");
    expect(priorityByKeywords("Hello po, good morning", null)).toBe("low");
  });
});
