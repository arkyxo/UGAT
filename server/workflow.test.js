import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const dir = mkdtempSync(path.join(tmpdir(), "ugat-flow-"));
Object.assign(process.env, {
  UGAT_DATA_DIR: dir, DEMO_PIN: "test-pin", PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "", GEMINI_API_KEY: "", OPENROUTER_API_KEY: "", TELEGRAM_BOT_TOKEN: "",
});

let base, server, em, store;
const T = {};

async function call(p, { method = "GET", token, body } = {}) {
  const res = await fetch(base + p, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, body: data };
}
const post = (p, user, body = {}) => call(p, { method: "POST", token: T[user], body });
const get = (p, user) => call(p, { token: T[user] });
const audit = async () => (await get("/api/audit?limit=2000", "admin")).body.items;

async function assigned(stationId, extra = {}) {
  const i = await em.createIncident({ text: "Sunog! Tawagan ako sa 0917 123 4567", from: "Pedro Santos", contact: "09171234567", location: "Mabini St.", lat: 14.6005123, lng: 120.9851987, source: "api", ...extra });
  await em.confirmIncident(i.id, { username: "operator" });
  const out = await em.dispatchTo(i.id, stationId, { username: "operator" });
  return out.incident ?? (await em.getIncident(i.id));
}

beforeAll(async () => {
  const { app } = await import("./index.js");
  const { ensureSeed } = await import("./seed.js");
  em = await import("./emergency.js");
  store = await import("./store.js");
  await ensureSeed();
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const u of ["admin", "operator", "mayor", "bfp-1", "bfp-2", "bfp-3", "infra-head", "infra-sup", "san-head"]) {
    T[u] = (await call("/api/login", { method: "POST", body: { username: u, pin: "test-pin" } })).body.token;
  }
});

afterAll(() => {
  server?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("safe permission list for the frontend", () => {
  it("sends each user only their own permissions", async () => {
    const me = (await get("/api/me", "mayor")).body.user;
    expect(me.permissions).toContain("audit:view");
    expect(me.permissions).not.toContain("data:contact");
    expect(me.pinHash).toBeUndefined();
  });
  it("ignores role, dept and stationId sent in request bodies", async () => {
    const login = await call("/api/login", { method: "POST", body: { username: "bfp-2", pin: "test-pin", role: "admin", stationId: 1 } });
    expect(login.body.user.role).toBe("station");
    expect(login.body.user.stationId).toBe(2);
    const t = login.body.token;
    expect((await call("/api/inbox", { token: t })).status).toBe(403);
    const i = await assigned(1);
    const r = await call(`/api/incidents/${i.id}/action`, { method: "POST", token: t, body: { action: "acknowledged", stationId: 1, role: "admin" } });
    expect(r.status).toBe(403);
  });
});

describe("data visibility", () => {
  let inc;
  beforeAll(async () => {
    inc = await assigned(1);
    await store.addItem({ date: new Date().toISOString(), text: "Baha dito, text 0918 765 4321", from: "Ana Cruz", chatId: 555, lat: 14.6012345, lng: 120.9856789, photo: { gps: { lat: 14.6012345, lng: 120.9856789 } } });
  });
  it("gives operators identity and exact GPS but never the raw contact in lists", async () => {
    const i = (await get(`/api/incidents/${inc.id}`, "operator")).body.incident;
    expect(i.from).toBe("Pedro Santos");
    expect(i.lat).toBe(14.6005123);
    expect(i.contact).toBeNull();
    expect(i.contactOnFile).toBe(true);
    expect(i.text).not.toContain("0917");
  });
  it("gives executives evidence with rounded GPS and no identity", async () => {
    const i = (await get(`/api/incidents/${inc.id}`, "mayor")).body.incident;
    expect(i.from).toBeNull();
    expect(i.identityHidden).toBe(true);
    expect(i.lat).toBe(14.6005);
    expect(i.mapsLink).not.toContain("14.6005123");
    expect((await get(`/api/incidents/${inc.id}/contact`, "mayor")).status).toBe(403);
    const item = (await get("/api/inbox", "mayor")).body.items.find((x) => x.text.includes("Baha dito"));
    expect(item.from).toBeUndefined();
    expect(item.chatId).toBeUndefined();
    expect(item.lat).toBe(14.6012);
    expect(item.photo.gps.lng).toBe(120.9857);
    expect(item.text).toContain("[phone hidden]");
  });
  it("gives stations the exact location but not identity or contact", async () => {
    const i = (await get(`/api/incidents/${inc.id}`, "bfp-1")).body.incident;
    expect(i.lat).toBe(14.6005123);
    expect(i.from).toBeNull();
    expect((await get(`/api/incidents/${inc.id}/contact`, "bfp-1")).status).toBe(403);
  });
  it("keeps department staff out of incidents", async () => {
    expect((await get("/api/incidents", "infra-head")).status).toBe(403);
    expect((await get(`/api/incidents/${inc.id}`, "infra-head")).status).toBe(403);
  });
  it("reveals contact only on request, and logs the access without the number", async () => {
    const r = await get(`/api/incidents/${inc.id}/contact`, "operator");
    expect(r.body.contact).toBe("09171234567");
    const e = (await audit()).find((a) => a.kind === "contact.viewed" && a.subject === inc.ref);
    expect(e.actor).toBe("operator");
    expect(JSON.stringify(e)).not.toContain("0917");
  });
  it("does not put the reporter's name in the audit log", async () => {
    expect(JSON.stringify(await audit())).not.toContain("Pedro Santos");
  });
  it("sends only ids and statuses on the live feed", async () => {
    const t = (await post("/api/stream-ticket", "operator", { audience: "operators" })).body.ticket;
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/stream?ticket=${t}&lastId=0`, { signal: ctrl.signal });
    const reader = res.body.getReader();
    let text = "";
    const until = Date.now() + 3000;
    while (!text.includes("incident.") && Date.now() < until) text += new TextDecoder().decode((await reader.read()).value);
    ctrl.abort();
    expect(text).toContain("incident.");
    expect(text).not.toMatch(/Pedro|0917|"lat"|"contact"/);
  });
});

describe("incident handoffs", () => {
  it("requires a reason and an active, different station", async () => {
    const i = await assigned(1);
    expect((await post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 2, reason: " " })).status).toBe(400);
    expect((await post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 1, reason: "x" })).status).toBe(409);
    expect((await post(`/api/incidents/${i.id}/handoffs`, "bfp-2", { toStationId: 3, reason: "x" })).status).toBe(403);
  });
  it("keeps ownership until the receiving station accepts, then records the full history", async () => {
    const i = await assigned(1);
    const r = await post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 2, reason: "Engine 1 is out of service" });
    expect(r.status).toBe(200);
    expect(r.body.incident.stationId).toBe(1);
    expect((await get(`/api/incidents/${i.id}`, "bfp-2")).status).toBe(200);
    expect((await post(`/api/incidents/${i.id}/action`, "bfp-2", { action: "acknowledged" })).status).toBe(403);
    expect((await post(`/api/incidents/${i.id}/handoffs/1/accept`, "bfp-3")).status).toBe(403);
    expect((await post(`/api/incidents/${i.id}/handoffs/1/accept`, "bfp-1")).status).toBe(403);
    const a = await post(`/api/incidents/${i.id}/handoffs/1/accept`, "bfp-2", { note: "On it" });
    expect(a.status).toBe(200);
    expect(a.body.incident).toMatchObject({ stationId: 2, status: "acknowledged" });
    expect(a.body.incident.resolvedAt).toBeNull();
    expect(a.body.handoff).toMatchObject({ from: 1, to: 2, initiatedBy: "bfp-1", reason: "Engine 1 is out of service", status: "accepted", decidedBy: "bfp-2", note: "On it" });
    expect(a.body.handoff.initiatedAt && a.body.handoff.decidedAt).toBeTruthy();
    expect(a.body.handoff.previousResponse.status).toBe("dispatched");
    expect((await post(`/api/incidents/${i.id}/handoffs/1/reject`, "bfp-2", { note: "late" })).status).toBe(409);
    expect((await get(`/api/incidents/${i.id}`, "bfp-1")).status).toBe(403);
    const log = await audit();
    expect(log.some((e) => e.kind === "incident.handoff_requested" && e.actor === "bfp-1")).toBe(true);
    expect(log.some((e) => e.kind === "incident.handoff_accepted" && e.actor === "bfp-2")).toBe(true);
  });
  it("does not change ownership when a handoff is rejected or cancelled", async () => {
    const i = await assigned(1);
    await post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 2, reason: "Closer unit" });
    expect((await post(`/api/incidents/${i.id}/handoffs/1/reject`, "bfp-2", { note: "" })).status).toBe(400);
    const r = await post(`/api/incidents/${i.id}/handoffs/1/reject`, "bfp-2", { note: "No units free" });
    expect(r.body.incident.stationId).toBe(1);
    await post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 3, reason: "Try South" });
    const c = await post(`/api/incidents/${i.id}/handoffs/2/cancel`, "operator");
    expect(c.body.incident.stationId).toBe(1);
    expect(c.body.incident.handoffs.map((h) => h.status)).toEqual(["rejected", "cancelled"]);
  });
  it("allows only one of two simultaneous handoffs or acceptances", async () => {
    const i = await assigned(1);
    const both = await Promise.all([
      post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 2, reason: "a" }),
      post(`/api/incidents/${i.id}/handoffs`, "operator", { toStationId: 3, reason: "b" }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    const h = (await get(`/api/incidents/${i.id}`, "operator")).body.incident.pendingHandoff;
    const who = h.to === 2 ? "bfp-2" : "bfp-3";
    const twice = await Promise.all([post(`/api/incidents/${i.id}/handoffs/${h.id}/accept`, who), post(`/api/incidents/${i.id}/handoffs/${h.id}/accept`, who)]);
    expect(twice.map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("blocks resolving while a handoff is pending, and handing off closed incidents", async () => {
    const i = await assigned(1);
    await post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 2, reason: "x" });
    expect((await post(`/api/incidents/${i.id}/action`, "bfp-1", { action: "resolved" })).body.error).toBe("handoff_pending");
    await post(`/api/incidents/${i.id}/handoffs/1/cancel`, "bfp-1");
    expect((await post(`/api/incidents/${i.id}/action`, "bfp-1", { action: "resolved", note: "Out" })).status).toBe(200);
    expect((await post(`/api/incidents/${i.id}/handoffs`, "bfp-1", { toStationId: 2, reason: "x" })).status).toBe(409);
    const fa = await em.createIncident({ text: "prank", source: "api" });
    await em.rejectIncident(fa.id, { username: "operator" }, "prank");
    expect((await post(`/api/incidents/${fa.id}/handoffs`, "operator", { toStationId: 2, reason: "x" })).status).toBe(409);
  });
  it("does not let dispatch silently move an assigned incident", async () => {
    const i = await assigned(1);
    expect((await post(`/api/incidents/${i.id}/dispatch`, "operator", { stationId: 2 })).body.error).toBe("already_assigned");
  });
});

describe("escalation reopening", () => {
  let esc;
  beforeAll(async () => {
    const reports = [1, 2, 3].map((n) => ({ id: n, date: `2026-0${n}-01`, text: "Baha", resolvedAt: n < 3 ? `2026-0${n}-05` : null }));
    esc = (await post("/api/escalations", "operator", { c: "flood", a: "Mabini St.", reports })).body.escalation;
  });
  const status = (user, s, note, extra = {}) => post(`/api/escalations/${esc.id}/status`, user, { status: s, note, ...extra });
  it("rejects invalid transitions", async () => {
    expect((await status("infra-head", "reopened", "x")).status).toBe(409);
    expect((await status("infra-head", "flying", "")).status).toBe(400);
  });
  it("reopens a resolved escalation with a reason and keeps the earlier resolution", async () => {
    expect((await status("infra-head", "resolved", "Declogged")).status).toBe(200);
    expect((await status("infra-head", "acknowledged", "")).status).toBe(409);
    expect((await status("infra-head", "reopened", "")).status).toBe(400);
    expect((await status("san-head", "reopened", "Flooded again")).status).toBe(403);
    const r = await status("infra-sup", "reopened", "Flooded again on May 3", { department: "sanitation" });
    expect(r.status).toBe(200);
    expect(r.body.escalation.department).toBe("infrastructure");
    expect(r.body.escalation.reopenings[0]).toMatchObject({ by: "infra-sup", reason: "Flooded again on May 3" });
    expect(r.body.escalation.reopenings[0].previousResolution).toMatchObject({ by: "infra-head", note: "Declogged", round: 1 });
    await status("infra-head", "in_progress", "");
    const again = await status("mayor", "resolved", "Pipe replaced");
    expect(again.body.escalation.resolutions.map((x) => x.round)).toEqual([1, 2]);
    expect(again.body.escalation.updates.map((u) => u.status)).toEqual(["notified", "resolved", "reopened", "in_progress", "resolved"]);
    expect(again.body.escalation.updates.every((u) => u.at && u.by)).toBe(true);
    expect((await audit()).some((e) => e.kind === "escalation.reopened" && e.actor === "infra-sup")).toBe(true);
  });
  it("does not let operators change escalation status", async () => {
    expect((await status("operator", "reopened", "x")).status).toBe(403);
  });
});
