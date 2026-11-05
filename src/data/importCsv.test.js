import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { validate, validateJson, validateSheet, toReports, rangeOf } from "./importCsv.js";
import { detect, problemName } from "../engine/detect.js";
import { iso } from "../engine/format.js";

const read = (f) => fs.readFileSync(new URL(`./fixtures/${f}`, import.meta.url), "utf8");

describe("CSV import", () => {
  it("accepts the demo file and flags exactly the 4 planted problems", () => {
    const v = validate(read("ugat_demo_reports.csv"));
    expect(v.rejected).toHaveLength(0);
    const reports = toReports(v.accepted);
    expect(reports).toHaveLength(54);
    const { flagged } = detect(reports);
    expect(flagged.map((f) => `${problemName(f.c)} @ ${f.a}`).sort()).toEqual([
      "Clogged drain @ Sitio 7", "Flooding @ Sampaguita St.", "Garbage pile-up @ Burgos St.", "Streetlight out @ Magsaysay Ave.",
    ]);
  });

  it("rejects bad rows, keeps extra columns out, and handles quoted commas", () => {
    const v = validate(read("ugat_demo_validation_test.csv"));
    expect(v.accepted).toHaveLength(4);
    expect(v.rejected.map((r) => r.row)).toEqual([5, 6, 7]);
    expect(v.accepted[2].text).toContain("malalim");
  });

  it("accepts the recommended UGAT_Reports template columns", () => {
    const v = validate(read("ugat_template_format.csv"));
    expect(v.rejected).toHaveLength(0);
    expect(v.accepted).toHaveLength(4);
    const reports = toReports(v.accepted);
    expect(reports[0].text).toContain("Baha");
    expect(reports[0].resolvedAt).not.toBeNull();
    expect(reports[1].resolvedAt).toBeNull();
    expect(reports[2].resolvedAt).toBeNull();
    expect(reports[3].resolvedAt).not.toBeNull();
  });

  it("keeps dates stable across time zones and builds a month-aligned range", () => {
    const reports = toReports(validate(read("ugat_demo_reports.csv")).accepted);
    expect(iso(reports[0].date)).toBe("2026-01-12");
    const { start, end } = rangeOf(reports);
    expect(iso(start)).toBe("2026-01-01");
    expect(iso(end)).toBe("2026-11-01");
  });

  it("strips a UTF-8 BOM so the header still matches", () => {
    expect(validate("\uFEFFdate,text\n2026-01-01,Baha sa Sitio 1").accepted).toHaveLength(1);
  });

  it("reads tab-separated rows like the ones Excel and Sheets copy to the clipboard", () => {
    const v = validate("date\ttext\tresolved\n2026-01-05\tSira ang poste sa Luna St.\t2026-01-07\n2026-01-20\tSira pa rin\t");
    expect(v.accepted).toHaveLength(2);
    expect(v.accepted[0].resolved).toBe("2026-01-07");
    expect(v.accepted[1].resolved).toBeNull();
  });

  it("skips blank spacer rows instead of rejecting them", () => {
    const v = validate("date,text\n2026-01-05,Baha\n\n2026-01-06,Umulan ulit");
    expect(v.accepted).toHaveLength(2);
    expect(v.rejected).toHaveLength(0);
  });
});

describe("JSON import", () => {
  it("accepts an array of report objects with aliased field names", () => {
    const v = validateJson(JSON.stringify([
      { created_at: "2026-02-01", message: "Bara ang kanal sa Burgos St." },
      { reported: "2026-02-10", description: "Umulit ang bara", resolved_at: "2026-02-12" },
    ]));
    expect(v.accepted).toHaveLength(2);
    expect(v.accepted[1].resolved).toBe("2026-02-12");
  });

  it("finds the list under a reports key and rejects non-object items", () => {
    const v = validateJson(JSON.stringify({ reports: [{ date: "2026-02-01", text: "Baha" }, "junk"] }));
    expect(v.accepted).toHaveLength(1);
    expect(v.rejected).toHaveLength(1);
  });

  it("explains bad JSON instead of throwing", () => {
    expect(validateJson("{oops").error).toMatch(/JSON/);
    expect(validateJson('{"nope":1}').error).toMatch(/no list of reports/);
  });
});

describe("spreadsheet import", () => {
  it("validates sheet rows (array of arrays) the same way as CSV", () => {
    const v = validateSheet([
      ["Date", "Report", "Closed"],
      ["2026-03-01", "Sira ang ilaw sa Magsaysay Ave.", "2026-03-03"],
      ["not-a-date", "Walang petsa"],
    ]);
    expect(v.accepted).toHaveLength(1);
    expect(v.rejected).toHaveLength(1);
  });
});
