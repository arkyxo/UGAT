import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";

const dir = mkdtempSync(path.join(tmpdir(), "ugat-sec-"));
Object.assign(process.env, {
  UGAT_DATA_DIR: dir, DEMO_PIN: "test-pin", PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "", GEMINI_API_KEY: "", OPENROUTER_API_KEY: "", TELEGRAM_BOT_TOKEN: "",
});

let base, server, auth;
const tokens = {};

async function call(p, { method = "GET", token, body, headers = {} } = {}) {
  const res = await fetch(base + p, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { }
  return { status: res.status, body: data };
}

async function signIn(username, pin = "test-pin") {
  const r = await call("/api/login", { method: "POST", body: { username, pin } });
  return r.body.token;
}

const auditKinds = async () => (await call("/api/audit?limit=1000", { token: tokens.admin })).body.items;

beforeAll(async () => {
  const { app } = await import("./index.js");
  const { ensureSeed } = await import("./seed.js");
  auth = await import("./auth.js");
  await ensureSeed();
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const u of ["admin", "operator", "mayor", "bfp-1", "bfp-2", "infra-head", "san-head"]) tokens[u] = await signIn(u);
});

afterAll(() => {
  server?.close();
  rmSync(dir, { recursive: true, force: true });
});

afterEach(() => vi.restoreAllMocks());

describe("unauthenticated requests", () => {
  const routes = [
    ["GET", "/api/inbox"], ["GET", "/api/photo/1"], ["POST", "/api/inbox/1/resolve"], ["POST", "/api/inbox/1/confirm"],
    ["DELETE", "/api/admin/inbox"], ["GET", "/api/admin/inbox"], ["GET", "/api/incidents"], ["POST", "/api/incidents/1/verify"], ["POST", "/api/escalations"],
    ["GET", "/api/escalations"], ["POST", "/api/escalations/1/status"], ["GET", "/api/stations"], ["POST", "/api/stations/1/active"],
    ["GET", "/api/audit"], ["POST", "/api/label"], ["POST", "/api/ask"], ["POST", "/api/stream-ticket"],
  ];
  it.each(routes)("%s %s returns 401", async (method, p) => {
    const r = await call(p, { method, body: method === "GET" || method === "DELETE" ? undefined : {} });
    expect(r.status).toBe(401);
    expect(r.body.error).toBe("sign_in_required");
  });
  it("does not accept a token in the URL", async () => {
    expect((await call(`/api/inbox?token=${tokens.operator}`)).status).toBe(401);
  });
  it("rejects a made-up token", async () => {
    const r = await call("/api/inbox", { token: "a".repeat(64) });
    expect(r.status).toBe(401);
    expect(r.body.error).toBe("session_expired");
  });
});

describe("role checks", () => {
  it.each([
    ["bfp-1", "GET", "/api/inbox"],
    ["infra-head", "GET", "/api/inbox"],
    ["mayor", "POST", "/api/inbox/1/resolve"],
    ["mayor", "POST", "/api/inbox/1/confirm"],
    ["operator", "DELETE", "/api/admin/inbox"],
    ["operator", "GET", "/api/admin/inbox"],
    ["mayor", "GET", "/api/admin/inbox"],
    ["infra-head", "POST", "/api/escalations"],
    ["bfp-1", "POST", "/api/escalations"],
    ["operator", "GET", "/api/audit"],
    ["bfp-1", "POST", "/api/label"],
    ["mayor", "POST", "/api/stations/1/active"],
    ["bfp-1", "POST", "/api/incidents/1/verify"],
  ])("%s cannot %s %s", async (user, method, p) => {
    const r = await call(p, { method, token: tokens[user], body: method === "GET" || method === "DELETE" ? undefined : {} });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("forbidden");
  });
  it("lets authorized roles through", async () => {
    expect((await call("/api/inbox", { token: tokens.operator })).status).toBe(200);
    expect((await call("/api/inbox", { token: tokens.mayor })).status).toBe(200);
    expect((await call("/api/audit", { token: tokens.mayor })).status).toBe(200);
    expect((await call("/api/escalations", { token: tokens["infra-head"] })).status).toBe(200);
    expect((await call("/api/incidents", { token: tokens["bfp-1"] })).status).toBe(200);
  });
  it("lets only the admin clear the inbox, and logs it", async () => {
    const r = await call("/api/admin/inbox", { method: "DELETE", token: tokens.admin });
    expect(r.status).toBe(200);
    const e = (await auditKinds()).find((a) => a.kind === "inbox.cleared");
    expect(e).toMatchObject({ actor: "admin", subject: "live inbox" });
  });
});

describe("public citizen submission", () => {
  it("accepts a report without signing in", async () => {
    const r = await call("/api/ingest", { method: "POST", body: { text: "Baha sa Mabini St.", from: "Juan Dela Cruz" } });
    expect(r.status).toBe(200);
    expect(r.body.item.id).toBeGreaterThan(0);
  });
  it("accepts an emergency report without signing in", async () => {
    const r = await call("/api/incidents", { method: "POST", body: { text: "Sunog sa Mabini St.", location: "Mabini St. near public market" } });
    expect(r.status).toBe(200);
    expect(r.body.incident.ref).toBeTruthy();
  });
  it("still validates the report", async () => {
    expect((await call("/api/ingest", { method: "POST", body: { text: " " } })).status).toBe(400);
    expect((await call("/api/ingest", { method: "POST", body: { text: "x".repeat(4001) } })).status).toBe(400);
  });
  it("hides the reporter's contact details from executives", async () => {
    const exec = (await call("/api/inbox", { token: tokens.mayor })).body.items;
    const op = (await call("/api/inbox", { token: tokens.operator })).body.items;
    expect(op.some((i) => i.from === "Juan Dela Cruz")).toBe(true);
    expect(exec.every((i) => i.from === undefined)).toBe(true);
    expect(exec.some((i) => i.fromHidden)).toBe(true);
  });
});

describe("audit log for administrative actions", () => {
  it("records who confirmed and resolved a report", async () => {
    const id = (await call("/api/ingest", { method: "POST", body: { text: "Pothole on Rizal Ave." } })).body.item.id;
    expect((await call(`/api/inbox/${id}/confirm`, { method: "POST", token: tokens.operator, body: { confirmed: true } })).status).toBe(200);
    expect((await call(`/api/inbox/${id}/resolve`, { method: "POST", token: tokens.operator, body: {} })).status).toBe(200);
    const log = await auditKinds();
    for (const kind of ["inbox.confirmed", "inbox.resolved"]) {
      const e = log.find((a) => a.kind === kind && a.subject === `report #${id}`);
      expect(e.actor).toBe("operator");
      expect(new Date(e.at).getTime()).not.toBeNaN();
    }
  });
  it("records successful and failed sign-ins", async () => {
    await call("/api/login", { method: "POST", body: { username: "peace-sup", pin: "wrong" } });
    const log = await auditKinds();
    expect(log.some((a) => a.kind === "login" && a.actor === "operator")).toBe(true);
    expect(log.some((a) => a.kind === "login.failed" && a.actor === "peace-sup")).toBe(true);
  });
});

describe("sign-in protection", () => {
  it("rejects a wrong PIN", async () => {
    const r = await call("/api/login", { method: "POST", body: { username: "operator", pin: "nope" } });
    expect(r.status).toBe(401);
    expect(r.body.error).toBe("bad_credentials");
    expect(r.body.token).toBeUndefined();
  });
  it("blocks an account after 5 wrong PINs, even with the right PIN", async () => {
    for (let i = 0; i < 5; i++) await call("/api/login", { method: "POST", body: { username: "san-sup", pin: "nope" } });
    const r = await call("/api/login", { method: "POST", body: { username: "san-sup", pin: "test-pin" } });
    expect(r.status).toBe(429);
    expect(r.body.error).toBe("too_many_attempts");
  });
  it("stores only hashed tokens and salted PIN hashes", () => {
    const sessions = readFileSync(path.join(dir, "sessions.json"), "utf8");
    expect(sessions).not.toContain(tokens.operator);
    const users = JSON.parse(readFileSync(path.join(dir, "users.json"), "utf8")).items;
    expect(users.every((u) => u.pinHash.startsWith("scrypt$") && !u.pin)).toBe(true);
    expect(JSON.stringify(users)).not.toContain("test-pin");
  });
});

describe("sessions", () => {
  it("logout invalidates the token", async () => {
    const t = await signIn("safety-head");
    expect((await call("/api/me", { token: t })).body.user.username).toBe("safety-head");
    expect((await call("/api/logout", { method: "POST", token: t })).status).toBe(200);
    const r = await call("/api/escalations", { token: t });
    expect(r.status).toBe(401);
    expect(r.body.error).toBe("session_expired");
    expect((await auditKinds()).some((a) => a.kind === "logout" && a.actor === "safety-head")).toBe(true);
  });
  it("expires a session after it sits idle too long", async () => {
    const t = await signIn("peace-head");
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + auth.IDLE_TTL + 1000);
    const r = await call("/api/escalations", { token: t });
    expect(r.status).toBe(401);
    expect(r.body.error).toBe("session_expired");
  });
  it("expires a session after its maximum lifetime even when active", async () => {
    const t = await signIn("infra-sup");
    const start = Date.now();
    const clock = vi.spyOn(Date, "now");
    for (let h = 1; h <= 12; h++) {
      clock.mockReturnValue(start + h * 60 * 60 * 1000 - 1000);
      expect((await call("/api/escalations", { token: t })).status).toBe(200);
    }
    clock.mockReturnValue(start + auth.SESSION_TTL + 1000);
    expect((await call("/api/escalations", { token: t })).status).toBe(401);
  });
});

describe("cross-department and cross-station access", () => {
  let esc, incident;
  beforeAll(async () => {
    const reports = [1, 2, 3].map((i) => ({ id: i, date: `2026-0${i}-01`, text: "Baha sa Mabini", resolvedAt: i < 3 ? `2026-0${i}-05` : null }));
    esc = (await call("/api/escalations", { method: "POST", token: tokens.operator, body: { c: "flood", a: "Mabini St.", reports } })).body.escalation;
    const created = (await call("/api/incidents", { method: "POST", body: { text: "Fire at the market", location: "Mabini St. near public market", lat: 14.6005, lng: 120.985 } })).body.incident;
    incident = (await call(`/api/incidents/${created.id}/verify`, { method: "POST", token: tokens.operator, body: {} })).body.incident;
  });
  it("records the escalation creator from the session", async () => {
    expect(esc.department).toBe("infrastructure");
    expect((await auditKinds()).find((a) => a.kind === "escalation.created" && a.subject === esc.ref).actor).toBe("operator");
  });
  it("keeps other departments out of an escalation", async () => {
    expect((await call(`/api/escalations/${esc.id}`, { token: tokens["san-head"] })).status).toBe(403);
    expect((await call(`/api/escalations/${esc.id}/status`, { method: "POST", token: tokens["san-head"], body: { status: "acknowledged" } })).status).toBe(403);
    expect((await call("/api/escalations", { token: tokens["san-head"] })).body.items.some((e) => e.id === esc.id)).toBe(false);
  });
  it("lets the assigned department update it, and logs the change", async () => {
    expect((await call(`/api/escalations/${esc.id}/status`, { method: "POST", token: tokens["infra-head"], body: { status: "acknowledged" } })).status).toBe(200);
    expect((await auditKinds()).some((a) => a.kind === "escalation.acknowledged" && a.actor === "infra-head")).toBe(true);
  });
  it("keeps other stations out of an incident", async () => {
    expect(incident.stationId).toBe(1);
    expect((await call(`/api/incidents/${incident.id}`, { token: tokens["bfp-2"] })).status).toBe(403);
    expect((await call(`/api/incidents/${incident.id}/action`, { method: "POST", token: tokens["bfp-2"], body: { action: "acknowledged" } })).status).toBe(403);
    expect((await call(`/api/incidents/${incident.id}/notes`, { method: "POST", token: tokens["bfp-2"], body: { text: "hi" } })).status).toBe(403);
    expect((await call("/api/incidents", { token: tokens["bfp-2"] })).body.items.some((i) => i.id === incident.id)).toBe(false);
  });
  it("lets the assigned station act on it", async () => {
    expect((await call(`/api/incidents/${incident.id}/action`, { method: "POST", token: tokens["bfp-1"], body: { action: "acknowledged" } })).status).toBe(200);
    expect((await auditKinds()).some((a) => a.kind === "incident.acknowledged" && a.actor === "bfp-1")).toBe(true);
  });
});

describe("live event stream", () => {
  const ticket = async (user, audience) => call("/api/stream-ticket", { method: "POST", token: tokens[user], body: { audience } });
  const open = async (t) => {
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/stream?ticket=${t}`, { signal: ctrl.signal });
    ctrl.abort();
    return res.status;
  };
  it("refuses the all-events stream to everyone but the admin", async () => {
    expect((await ticket("operator", "all")).status).toBe(403);
    expect((await ticket("mayor", "all")).status).toBe(403);
    expect((await ticket("admin", "all")).status).toBe(200);
  });
  it("limits stations and departments to their own feed", async () => {
    expect((await ticket("bfp-1", "operators")).status).toBe(403);
    expect((await ticket("bfp-1", "station:2")).status).toBe(403);
    expect((await ticket("infra-head", "dept:sanitation")).status).toBe(403);
    expect((await ticket("bfp-1", "station:1")).status).toBe(200);
    expect((await ticket("infra-head", "dept:infrastructure")).status).toBe(200);
  });
  it("needs a ticket, and each ticket works once", async () => {
    expect((await fetch(`${base}/api/stream?audience=operators`)).status).toBe(401);
    const t = (await ticket("operator", "operators")).body.ticket;
    expect(await open(t)).toBe(200);
    expect(await open(t)).toBe(401);
  });
});

describe("citizen rate limit", () => {
  it("slows down floods of reports from one address", async () => {
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await call("/api/ingest", { method: "POST", body: { text: `Report ${i}` } })).status);
    expect(codes).toContain(429);
    expect(codes.filter((c) => c === 200).length).toBeLessThanOrEqual(10);
  });
});
