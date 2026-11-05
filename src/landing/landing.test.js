import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";

const src = readFileSync(new URL("./Landing.jsx", import.meta.url), "utf8");

describe("public landing page", () => {
  it("never calls the UGAT API or imports dashboard data code", () => {
    expect(src).not.toMatch(/\/api\//);
    expect(src).not.toMatch(/fetch\(|EventSource|api\/client|data\/reports|engine\//);
  });
  it("links residents to Telegram and staff to the dashboard sign-in, not the portal", () => {
    expect(src).toContain("https://t.me/");
    expect(src).toContain('href="/dashboard"');
    expect(src).not.toMatch(/5174|portal/i);
  });
  it("marks planned features and disclaims official endorsement", () => {
    expect(src).toContain('status: "planned"');
    expect(src).toMatch(/not an official government service/);
  });
});
