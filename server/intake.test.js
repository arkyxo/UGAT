import { describe, it, expect } from "vitest";
import { parseIntake } from "./intake.js";

describe("parseIntake", () => {
  it("parses a clean JSON object", () => {
    expect(parseIntake('{"c":"flood","a":"Mabini St.","priority":"high","reason":"rising water"}'))
      .toEqual({ c: "flood", a: "Mabini St.", priority: "high", reason: "rising water", real: null, realReason: "" });
  });

  it("reads the AI's real-or-not judgement", () => {
    const o = parseIntake('{"c":"other","a":"Unknown","priority":"low","reason":"test","real":"No","realReason":"just a test message"}');
    expect(o.real).toBe("no");
    expect(o.realReason).toBe("just a test message");
  });

  it("tolerates code fences and extra prose", () => {
    const reply = 'Here is the classification:\n```json\n{"c":"light","a":"Rizal Ave.","priority":"medium","reason":"dark street"}\n```';
    expect(parseIntake(reply).c).toBe("light");
    expect(parseIntake(reply).priority).toBe("medium");
  });

  it("clamps values it does not recognise", () => {
    const o = parseIntake('{"c":"nonsense","a":"","priority":"extreme","reason":"x"}');
    expect(o.c).toBeNull();
    expect(o.a).toBe("Unknown");
    expect(o.priority).toBe("medium");
  });
});
