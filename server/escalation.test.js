import { describe, it, expect } from "vitest";
import { parseEscalation, assigneesFor, CONCEPT_DEPARTMENT } from "./escalation.js";

const USERS = [
  { username: "admin", role: "admin" },
  { username: "infra-sup", role: "dept", dept: "infrastructure", rank: "supervisor" },
  { username: "infra-head", role: "dept", dept: "infrastructure", rank: "head" },
  { username: "san-head", role: "dept", dept: "sanitation", rank: "head" },
  { username: "mayor", role: "executive" },
];

describe("parseEscalation", () => {
  it("parses a clean JSON object", () => {
    const o = parseEscalation('{"summary":"x","severity":"high","reason":"danger","department":"sanitation","resolution":"declog"}');
    expect(o.severity).toBe("high");
    expect(o.department).toBe("sanitation");
  });

  it("clamps unknown values", () => {
    const o = parseEscalation('{"summary":"","severity":"extreme","department":"space_force"}');
    expect(o.severity).toBe("medium");
    expect(o.department).toBeNull();
  });
});

describe("assigneesFor severity ladder", () => {
  it("low -> whole department", () => {
    const t = assigneesFor("low", "infrastructure", USERS).map((u) => u.username);
    expect(t).toContain("infra-sup");
    expect(t).toContain("infra-head");
    expect(t).not.toContain("mayor");
  });

  it("medium -> supervisor", () => {
    expect(assigneesFor("medium", "infrastructure", USERS).map((u) => u.username)).toEqual(["infra-sup"]);
  });

  it("high -> department head", () => {
    expect(assigneesFor("high", "infrastructure", USERS).map((u) => u.username)).toEqual(["infra-head"]);
  });

  it("critical -> head plus higher-ranking officials", () => {
    const t = assigneesFor("critical", "infrastructure", USERS).map((u) => u.username);
    expect(t).toContain("infra-head");
    expect(t).toContain("mayor");
    expect(t).toContain("admin");
  });

  it("falls back to executives when the department has no staff", () => {
    const t = assigneesFor("high", "sanitation", USERS).map((u) => u.username);
    expect(t).toEqual(["san-head"]);
    const none = assigneesFor("low", "health", USERS).map((u) => u.username);
    expect(none).toContain("mayor");
  });
});

describe("CONCEPT_DEPARTMENT", () => {
  it("maps known concepts to departments", () => {
    expect(CONCEPT_DEPARTMENT.fire).toBe("public_safety");
    expect(CONCEPT_DEPARTMENT.garbage).toBe("sanitation");
    expect(CONCEPT_DEPARTMENT.pothole).toBe("infrastructure");
  });
});
