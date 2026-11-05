import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const dir = mkdtempSync(path.join(tmpdir(), "ugat-admin-"));
Object.assign(process.env, { UGAT_DATA_DIR: dir, DEMO_PIN: "test-pin", TELEGRAM_BOT_TOKEN: "", GEMINI_API_KEY: "", ANTHROPIC_API_KEY: "", OPENROUTER_API_KEY: "", LLM_PROVIDER: "gemini" });

let base, server, store;
const T = {};
async function call(p, { method = "GET", token, body } = {}) {
  const res = await fetch(base + p, { method, headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const audit = async () => (await call("/api/audit?limit=1000", { token: T.admin })).body.items;

beforeAll(async () => {
  const { app } = await import("./index.js");
  const { ensureSeed } = await import("./seed.js");
  store = await import("./store.js");
  await ensureSeed();
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const u of ["admin", "operator", "mayor", "bfp-1", "infra-head"]) T[u] = (await call("/api/login", { method: "POST", body: { username: u, pin: "test-pin" } })).body.token;
});
afterAll(() => { server?.close(); rmSync(dir, { recursive: true, force: true }); });

describe("admin is portal-only", () => {
  it("signs in without the dashboard permissions", async () => {
    const { user } = (await call("/api/me", { token: T.admin })).body;
    expect(user.permissions).not.toContain("dashboard:view");
    expect(user.permissions).not.toContain("inbox:view");
    expect(user.permissions).toEqual(expect.arrayContaining(["admin:inbox", "inbox:clear", "reports:correct", "events:all", "audit:view", "incidents:dispatch", "escalations:severity"]));
  });
  it.each([["GET", "/api/inbox"], ["GET", "/api/photo/1"]])("gets 403 on dashboard route %s %s", async (method, p) => {
    const r = await call(p, { method, token: T.admin });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("forbidden");
  });
  it("no longer has a dashboard clear route", async () => {
    expect((await call("/api/inbox", { method: "DELETE", token: T.admin })).status).toBe(404);
  });
  it("keeps the dashboard working for operators and executives", async () => {
    expect((await call("/api/inbox", { token: T.operator })).status).toBe(200);
    expect((await call("/api/inbox", { token: T.mayor })).status).toBe(200);
  });
});

describe("admin actions through the portal", () => {
  let item;
  beforeAll(async () => { item = await store.addItem({ date: new Date().toISOString(), text: "Basura sa Rizal", c: "flood", a: "Rizl", via: "ai" }); });

  it("lists the live inbox only for the admin", async () => {
    const r = await call("/api/admin/inbox", { token: T.admin });
    expect(r.status).toBe(200);
    expect(r.body.items.some((i) => i.id === item.id && i.text === "Basura sa Rizal")).toBe(true);
    for (const u of ["operator", "mayor", "bfp-1", "infra-head"]) expect((await call("/api/admin/inbox", { token: T[u] })).status).toBe(403);
  });
  it("corrects, confirms and resolves reports, with audit entries", async () => {
    const fix = await call(`/api/inbox/${item.id}/correct`, { method: "POST", token: T.admin, body: { c: "garbage", a: "Rizal St.", reason: "Report is about garbage on Rizal St." } });
    expect(fix.body.item).toMatchObject({ c: "garbage", a: "Rizal St.", original: { c: "flood", a: "Rizl" } });
    expect((await call(`/api/inbox/${item.id}/confirm`, { method: "POST", token: T.admin, body: { confirmed: true } })).status).toBe(200);
    expect((await call(`/api/inbox/${item.id}/resolve`, { method: "POST", token: T.admin, body: {} })).status).toBe(200);
    const kinds = (await audit()).filter((e) => e.actor === "admin").map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["report.corrected", "inbox.confirmed", "inbox.resolved"]));
  });
  it("opens the all-events feed and logs it; nobody else can", async () => {
    const t = (u) => call("/api/stream-ticket", { method: "POST", token: T[u], body: { audience: "all" } });
    expect((await t("admin")).status).toBe(200);
    for (const u of ["operator", "mayor", "bfp-1", "infra-head"]) expect((await t(u)).status).toBe(403);
    expect((await audit()).some((e) => e.kind === "stream.all_opened" && e.actor === "admin")).toBe(true);
  });
  it("clears the inbox only for the admin, and logs it", async () => {
    for (const u of ["operator", "mayor"]) expect((await call("/api/admin/inbox", { method: "DELETE", token: T[u] })).status).toBe(403);
    const r = await call("/api/admin/inbox", { method: "DELETE", token: T.admin });
    expect(r.status).toBe(200);
    expect(r.body.removed).toBeGreaterThan(0);
    expect((await call("/api/admin/inbox", { token: T.admin })).body.items).toEqual([]);
    expect((await audit()).find((e) => e.kind === "inbox.cleared")).toMatchObject({ actor: "admin", subject: "live inbox" });
  });
  it("keeps the admin's system-wide portal access", async () => {
    for (const p of ["/api/incidents", "/api/escalations", "/api/stations", "/api/audit"]) expect((await call(p, { token: T.admin })).status).toBe(200);
  });
});

describe("admin has no AI analysis or new escalations", () => {
  const reports = [1, 2, 3].map((n) => ({ id: n, date: `2026-0${n}-01`, text: "Baha sa Mabini St.", resolvedAt: n < 3 ? `2026-0${n}-05` : null }));
  const post = (p, u, body = {}) => call(p, { method: "POST", token: T[u], body });
  it.each(["/api/label", "/api/explain", "/api/ask", "/api/suggest"])("admin gets 403 on %s", async (p) => {
    const r = await post(p, "admin", { reports, question: "x", context: "", categories: "flood = Flood" });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("forbidden");
  });
  it("admin gets 403 creating a recurring-issue escalation", async () => {
    expect((await post("/api/escalations", "admin", { c: "drain", a: "Mabini St.", reports })).status).toBe(403);
  });
  it("operators and executives keep AI analysis and escalation", async () => {
    for (const u of ["operator", "mayor"]) {
      for (const p of ["/api/explain", "/api/ask"]) expect((await post(p, u, { reports, question: "x", context: "" })).status).not.toBe(403);
    }
    expect((await post("/api/escalations", "operator", { c: "drain", a: "Mabini St.", reports })).status).toBe(200);
    expect((await post("/api/escalations", "mayor", { c: "garbage", a: "Rizal St.", reports })).status).toBe(200);
    for (const u of ["bfp-1", "infra-head"]) {
      expect((await post("/api/explain", u, { reports })).status).toBe(403);
      expect((await post("/api/escalations", u, { c: "drain", a: "Luna St.", reports })).status).toBe(403);
    }
  });
});

describe("admin still manages existing escalations and incidents", () => {
  const post = (p, u, body = {}) => call(p, { method: "POST", token: T[u], body });
  it("updates an existing escalation and reaches the severity review", async () => {
    const reports = [1, 2, 3].map((n) => ({ id: n, date: `2026-0${n}-01`, text: "Barado ang kanal", resolvedAt: n < 3 ? `2026-0${n}-05` : null }));
    const esc = (await post("/api/escalations", "operator", { c: "drain", a: "Bonifacio St.", reports })).body.escalation;
    expect((await call(`/api/escalations/${esc.id}`, { token: T.admin })).status).toBe(200);
    const r = await post(`/api/escalations/${esc.id}/status`, "admin", { status: "acknowledged", note: "Admin follow-up" });
    expect(r.status).toBe(200);
    expect(r.body.escalation.status).toBe("acknowledged");
    expect((await post(`/api/escalations/${esc.id}/severity`, "admin", { decision: "approve" })).status).toBe(409);
    expect((await audit()).some((e) => e.kind === "escalation.acknowledged" && e.actor === "admin")).toBe(true);
  });
  it("verifies, dispatches, responds to and notes an incident, and manages stations", async () => {
    const inc = (await call("/api/incidents", { method: "POST", body: { text: "May nahimatay sa Mabini St.", location: "Mabini St." } })).body.incident;
    let i = (await post(`/api/incidents/${inc.id}/verify`, "admin")).body.incident;
    expect(i.status).not.toBe("pending_verification");
    if (!i.stationId) i = (await post(`/api/incidents/${inc.id}/dispatch`, "admin", { stationId: 1 })).body.incident;
    expect(i.status).toBe("dispatched");
    expect((await post(`/api/incidents/${inc.id}/action`, "admin", { action: "acknowledged" })).body.incident.status).toBe("acknowledged");
    expect((await post(`/api/incidents/${inc.id}/notes`, "admin", { text: "Checked by admin" })).status).toBe(200);
    expect((await post("/api/stations/2/active", "admin", { active: true })).status).toBe(200);
    const kinds = (await audit()).filter((e) => e.actor === "admin").map((e) => e.kind);
    expect(kinds).toEqual(expect.arrayContaining(["incident.verified", "incident.acknowledged", "incident.note"]));
  });
});
