import { describe, it, expect } from "vitest";
import { parseEmergency, emergencyTypeByKeywords } from "./emergency.js";

describe("parseEmergency", () => {
  it("parses a clean JSON object", () => {
    expect(parseEmergency('{"type":"fire","severity":"critical","address":"Mabini St.","summary":"House on fire"}'))
      .toEqual({ type: "fire", severity: "critical", address: "Mabini St.", summary: "House on fire" });
  });

  it("tolerates code fences and extra prose", () => {
    const reply = 'Assessment:\n```json\n{"type":"medical","severity":"high","address":"","summary":"Man unconscious"}\n```';
    expect(parseEmergency(reply).type).toBe("medical");
  });

  it("clamps unknown types and severities", () => {
    const o = parseEmergency('{"type":"alien","severity":"extreme","address":"","summary":""}');
    expect(o.type).toBe("other");
    expect(o.severity).toBe("high");
  });
});

describe("emergencyTypeByKeywords", () => {
  it("recognises fire in English and Filipino", () => {
    expect(emergencyTypeByKeywords("May sunog sa barangay hall")).toBe("fire");
    expect(emergencyTypeByKeywords("The house is burning")).toBe("fire");
  });

  it("recognises other emergency types", () => {
    expect(emergencyTypeByKeywords("kailangan ng ambulansya, may nahimatay")).toBe("medical");
    expect(emergencyTypeByKeywords("may nabangga sa crossing")).toBe("accident");
    expect(emergencyTypeByKeywords("holdap sa tapat ng tindahan")).toBe("crime");
    expect(emergencyTypeByKeywords("binabaha na ang purok 3, umaakyat na tubig")).toBe("flood");
  });

  it("returns null for ordinary complaints", () => {
    expect(emergencyTypeByKeywords("patay ang streetlight sa rizal ave")).toBeNull();
    expect(emergencyTypeByKeywords("tambak na basura hindi nahahakot")).toBeNull();
  });
});
