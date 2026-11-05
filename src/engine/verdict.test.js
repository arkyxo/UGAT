import { describe, it, expect } from "vitest";
import { reportVerdict } from "./verdict.js";

const photo = (over = {}) => ({ ai: { status: "done", matches: "yes", screen: "no", generated: "no" }, gpsCheck: { status: "near", meters: 40 }, duplicateOf: null, ...over });

describe("reportVerdict", () => {
  it("is likely real when text and photo checks agree", () => {
    expect(reportVerdict({ real: "yes", via: "ai", photo: photo() }).level).toBe("likely_real");
    expect(reportVerdict({ real: "yes", via: "ai" }).level).toBe("likely_real");
  });

  it("is likely fake on any strong signal", () => {
    expect(reportVerdict({ real: "yes", photo: photo({ duplicateOf: { id: 3 } }) }).level).toBe("likely_fake");
    expect(reportVerdict({ real: "yes", photo: photo({ ai: { status: "done", matches: "yes", screen: "yes" } }) }).level).toBe("likely_fake");
    expect(reportVerdict({ real: "yes", photo: photo({ ai: { status: "done", matches: "yes", screen: "no", generated: "yes" } }) }).level).toBe("likely_fake");
    expect(reportVerdict({ real: "no", via: "ai" }).level).toBe("likely_fake");
  });

  it("is likely fake when the photo does not match and was taken away from the place", () => {
    const v = reportVerdict({ real: "yes", photo: photo({ ai: { status: "done", matches: "no" }, gpsCheck: { status: "far", meters: 3652 } }) });
    expect(v.level).toBe("likely_fake");
    expect(v.reasons).toContain("Photo taken 3.7 km from the typed place");
    expect(reportVerdict({ real: "yes", photo: photo({ ai: { status: "done", matches: "no" }, gpsCheck: { status: "no_gps" } }) }).level).toBe("needs_review");
  });

  it("needs review on weak signals or no AI opinion", () => {
    expect(reportVerdict({ real: "yes", photo: photo({ gpsCheck: { status: "far", meters: 4000 } }) }).level).toBe("needs_review");
    expect(reportVerdict({ real: null, via: "keywords" }).level).toBe("needs_review");
  });

  it("waits while checks are still running", () => {
    expect(reportVerdict({ real: null, via: "pending" }).level).toBe("checking");
    expect(reportVerdict({ real: "yes", photo: photo({ ai: { status: "pending" } }) }).level).toBe("checking");
  });
});
