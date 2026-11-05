import React, { useState } from "react";
import { FileUp, CheckCircle2, XCircle, ClipboardPaste, FileSpreadsheet, ClipboardCheck, Database, Download, Info } from "lucide-react";
import PageHeader from "../components/PageHeader.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { validate, validateJson, validateSheet, toReports } from "../data/importCsv.js";

const ACCEPT = ".csv,.tsv,.txt,.json,.xlsx,.xls,.svg";

async function validateFile(f) {
  const ext = (f.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase();
  if (ext === "xlsx" || ext === "xls") {
    const buf = await f.arrayBuffer();
    const XLSX = await import("xlsx");
    const wb = XLSX.read(buf, { type: "array" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    if (!ws) return { error: "The spreadsheet has no sheets." };
    return validateSheet(XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }));
  }
  const text = await f.text();
  if (ext === "json") return validateJson(text);
  if (ext === "svg" || /^\s*<svg[\s>]/i.test(text)) {
    return { error: "SVG files are images, not report data. Export the data as CSV, Excel, or JSON instead." };
  }
  return validate(text);
}

export default function ImportData({ active, demoCount, imported, onUse, onSwitch }) {
  const [result, setResult] = useState(null);
  const [fileName, setFileName] = useState("");
  const [pasted, setPasted] = useState("");
  const [reading, setReading] = useState(false);

  async function onFile(e) {
    const f = e.target.files?.[0];
    setResult(null); setFileName("");
    if (!f) return;
    setFileName(f.name); setReading(true);
    try {
      setResult(await validateFile(f));
    } catch {
      setResult({ error: "Could not read this file." });
    }
    setReading(false);
    e.target.value = "";
  }

  function onPaste() {
    setFileName("");
    const text = pasted.trim();
    if (!text) return setResult(null);
    setResult(text.startsWith("{") || text.startsWith("[") ? validateJson(text) : validate(text));
  }

  return (
    <>
      <PageHeader title="Import Data">
        Add a spreadsheet of citizen reports — Excel, CSV, or paste the rows straight in.
        Everything is checked right here in your browser; nothing gets uploaded.
      </PageHeader>

      <div className="panel">
        <h2><FileSpreadsheet size={15} aria-hidden="true" /> What your file should look like</h2>
        <p className="note" style={{ margin: "4px 0 4px" }}>
          A spreadsheet — or pasted rows — where the first row is a header. Only two columns are required.
        </p>

        <div className="fmtrow">
          <span className="fmtlabel">Formats</span>
          <span className="fmtbadges">
            <span className="fmtbadge">XLSX</span><span className="fmtbadge">XLS</span><span className="fmtbadge">CSV</span><span className="fmtbadge">TSV</span><span className="fmtbadge">JSON</span>
          </span>
        </div>
        <div className="fmtrow">
          <span className="fmtlabel">Required</span>
          <span><code>date</code> <code>text</code> <span className="fmtmute">— when it was filed + what the resident wrote</span></span>
        </div>
        <div className="fmtrow">
          <span className="fmtlabel">Optional</span>
          <span><code>resolved</code> <span className="fmtmute">— the date it was marked done; leave empty if still open</span></span>
        </div>
        <div className="fmtrow">
          <span className="fmtlabel">JSON</span>
          <span className="fmtmute">An array of reports, or an object with a <code>reports</code> list. Extra columns are ignored.</span>
        </div>

        <div className="sheetprev" role="img" aria-label="Example of the expected spreadsheet layout">
          <table className="sheet">
            <thead>
              <tr><th>Name</th><th>Date</th><th>Time</th><th>Complain/Report</th><th>Status</th><th>Status Date</th></tr>
            </thead>
            <tbody>
              <tr><td>Maria</td><td>2026-03-14</td><td>08:20</td><td>Baha sa Sampaguita St.</td><td>Resolved</td><td>2026-03-16</td></tr>
              <tr><td>Juan</td><td>2026-04-02</td><td>17:45</td><td>Baha ulit, hanggang tuhod</td><td>Open</td><td></td></tr>
            </tbody>
          </table>
          <p className="sheetcap">
            <Info size={13} aria-hidden="true" />
            <span>The UGAT template imports directly — a <code>Status Date</code> counts as resolved only when the <code>Status</code> is Resolved, Done, Closed, Fixed or Completed.</span>
          </p>
        </div>
        <div className="btnrow">
          <a className="btn" style={{ textDecoration: "none", textAlign: "center" }} href="/UGAT_Reports_Template.xlsx" download>
            <Download size={14} aria-hidden="true" /> Excel template (.xlsx)
          </a>
          <a className="btn ghost" style={{ textDecoration: "none", textAlign: "center" }} href="/UGAT_Reports_Template.csv" download>
            <Download size={14} aria-hidden="true" /> CSV template (.csv)
          </a>
        </div>
        <label className="dropzone">
          <input type="file" accept={ACCEPT} onChange={onFile} />
          <FileUp size={26} aria-hidden="true" />
          <b>{reading ? `Reading ${fileName}…` : fileName || "Choose a file"}</b>
          <span>Excel, CSV, TSV, or JSON. The file is checked first — nothing changes until you choose to use it.</span>
        </label>
      </div>

      <div className="panel">
        <h2><ClipboardPaste size={14} aria-hidden="true" /> Or paste the data</h2>
        <p className="note" style={{ marginTop: 0 }}>
          Copy rows out of Excel or Google Sheets and paste them here — headers included. CSV, TSV, and JSON text work too.
        </p>
        <textarea
          className="pastebox" rows={6} value={pasted}
          placeholder={"date,text,resolved\n2026-03-14,Baha sa Sampaguita St.,2026-03-16"}
          onChange={(e) => setPasted(e.target.value)}
        />
        <button className="btn sm pastebtn" onClick={onPaste}>
          <ClipboardCheck size={13} aria-hidden="true" /> Check pasted data
        </button>
      </div>

      {result?.error && (
        <div className="panel" role="alert">
          <h2><XCircle size={14} aria-hidden="true" /> Could not read this data</h2>
          <p className="errrow">{result.error}</p>
        </div>
      )}

      {result && !result.error && (
        <div className="panel">
          <h2><ClipboardCheck size={15} aria-hidden="true" /> Validation preview</h2>
          <p className="note" style={{ marginTop: 0 }}>
            <CheckCircle2 size={14} aria-hidden="true" /> {result.accepted.length} rows accepted{" "}
            {result.rejected.length > 0 && <>(<StatusBadge tone="error">{result.rejected.length} rejected</StatusBadge>)</>}
          </p>
          <div className="tw cardsm">
            <table>
              <thead><tr><th>Row</th><th>Date</th><th>Text</th><th>Resolved</th></tr></thead>
              <tbody>
                {result.accepted.slice(0, 8).map((r) => (
                  <tr key={r.row}><td data-label="Row">{r.row}</td><td data-label="Date">{r.date}</td><td data-label="Text">{r.text}</td><td data-label="Resolved">{r.resolved ?? "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.accepted.length > 8 && <p className="note">Showing first 8 of {result.accepted.length} accepted rows.</p>}
          {result.rejected.length > 0 && (
            <>
              <h2 className="gap">Rejected rows</h2>
              <div className="tw cardsm">
                <table>
                  <thead><tr><th>Row</th><th>Reason</th></tr></thead>
                  <tbody>
                    {result.rejected.map((r) => <tr key={r.row} className="errrow"><td data-label="Row">{r.row}</td><td data-label="Reason">{r.reason}</td></tr>)}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {result.accepted.length > 0 && (
            <>
              <button className="btn" style={{ marginTop: 16 }} onClick={() => onUse(toReports(result.accepted), fileName || "Pasted data")}>
                Use these {result.accepted.length} reports in the analysis
              </button>
              <p className="note">Rejected rows are left out. The dashboard, issues and assistant will switch to this data; the demo data stays available.</p>
            </>
          )}
        </div>
      )}

      <div className="panel">
        <h2><Database size={15} aria-hidden="true" /> Datasets</h2>
        <p className="note" style={{ marginTop: 0 }}>
          The built-in demo data is always kept. An imported file is loaded beside it, and you can switch between them at any time.
          Importing a new file replaces the previous imported one.
        </p>
        <div className="tw cardsm">
          <table>
            <thead><tr><th>Dataset</th><th>Reports</th><th>Label</th><th>Status</th></tr></thead>
            <tbody>
              <tr>
                <td data-label="Dataset">Built-in sample</td>
                <td data-label="Reports">{demoCount}</td>
                <td data-label="Label">Demo</td>
                <td data-label="Status">
                  {active === "demo" ? <b>In use</b> : <button className="btn ghost flush" onClick={() => onSwitch("demo")}>Use this</button>}
                </td>
              </tr>
              {imported && (
                <tr>
                  <td data-label="Dataset">{imported.name}</td>
                  <td data-label="Reports">{imported.reports.length}</td>
                  <td data-label="Label">Imported</td>
                  <td data-label="Status">
                    {active === "imported" ? <b>In use</b> : <button className="btn ghost flush" onClick={() => onSwitch("imported")}>Use this</button>}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="note">
          The sample set has 4 planted recurring problems plus realistic decoys, so detection accuracy can be measured against known truth.
          Imported files have no ground truth, so accuracy scores are only shown for the sample set.
        </p>
      </div>
    </>
  );
}