import { describe, it, expect } from "vitest";
import { PERMISSIONS, ROLES, hasPermission, permissionsFor, canAccessStation, canAccessDepartment, maskPhones, roundCoord } from "./permissions.js";

const u = (role, extra = {}) => ({ role, ...extra });

describe("permission matrix", () => {
  it("only names the five system roles", () => {
    expect(Object.values(PERMISSIONS).flat().every((r) => ROLES.includes(r))).toBe(true);
  });
  it("gives the admin every permission", () => {
    expect(permissionsFor(u("admin"))).toEqual(Object.keys(PERMISSIONS));
  });
  it.each([
    ["dashboard:view", ["admin", "executive", "operator"]],
    ["inbox:confirm", ["admin", "operator"]],
    ["inbox:resolve", ["admin", "operator"]],
    ["inbox:clear", ["admin"]],
    ["issues:escalate", ["admin", "executive", "operator"]],
    ["escalations:update", ["admin", "executive", "dept"]],
    ["incidents:view", ["admin", "executive", "operator", "station"]],
    ["incidents:dispatch", ["admin", "executive", "operator"]],
    ["audit:view", ["admin", "executive"]],
    ["data:identity", ["admin", "operator"]],
    ["data:contact", ["admin", "operator"]],
    ["data:gps_exact", ["admin", "operator", "station"]],
  ])("%s is granted to exactly %j", (p, roles) => {
    expect(ROLES.filter((r) => hasPermission(u(r), p))).toEqual(roles);
  });
  it("denies unknown permissions and missing users", () => {
    expect(hasPermission(u("admin"), "nope")).toBe(false);
    expect(hasPermission(null, "inbox:view")).toBe(false);
  });
});

describe("ownership checks", () => {
  it("limits stations to their own station", () => {
    expect(canAccessStation(u("station", { stationId: 1 }), 1)).toBe(true);
    expect(canAccessStation(u("station", { stationId: 1 }), 2)).toBe(false);
    expect(canAccessStation(u("station", { stationId: 1 }), null)).toBe(false);
    expect(canAccessStation(u("operator"), 2)).toBe(true);
  });
  it("limits department staff to their own department", () => {
    expect(canAccessDepartment(u("dept", { dept: "sanitation" }), "sanitation")).toBe(true);
    expect(canAccessDepartment(u("dept", { dept: "sanitation" }), "infrastructure")).toBe(false);
    expect(canAccessDepartment(u("executive"), "infrastructure")).toBe(true);
  });
});

describe("privacy helpers", () => {
  it("masks Philippine mobile numbers in free text", () => {
    expect(maskPhones("Tawagan ako sa 0917 123 4567 o +639181234567")).toBe("Tawagan ako sa [phone hidden] o [phone hidden]");
  });
  it("rounds coordinates to about 11 m", () => {
    expect(roundCoord(14.601234)).toBe(14.6012);
    expect(roundCoord(null)).toBeNull();
  });
});
