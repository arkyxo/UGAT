import { describe, it, expect } from "vitest";
import { NAV } from "./AppSidebar.jsx";

describe("dashboard navigation", () => {
  it("keeps Overview first and outside the layer groups", () => {
    expect(NAV[0].title).toBeUndefined();
    expect(NAV[0].items.map((i) => i.id)).toEqual(["dashboard"]);
  });
  it("groups the screens by the three layers", () => {
    expect(NAV.slice(1).map((g) => g.title)).toEqual(["Citizen Intelligence", "Problem Intelligence", "Government Action"]);
    expect(NAV[1].items.map((i) => i.id)).toEqual(["inbox", "import"]);
    expect(NAV[2].items.map((i) => i.id)).toEqual(["issues"]);
  });
  it("keeps every existing screen reachable", () => {
    const ids = NAV.flatMap((g) => g.items).map((i) => i.id).filter(Boolean).sort();
    expect(ids).toEqual(["dashboard", "import", "inbox", "issues"]);
  });
  it("links Government Action to the Emergency Response Portal for roles that can see incidents or escalations", () => {
    const [portal] = NAV[3].items;
    expect(portal.href).toMatch(/^https?:\/\//);
    expect(portal.needs).toEqual(["incidents:view", "escalations:view"]);
  });
});
