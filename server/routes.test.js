import { describe, it, expect } from "vitest";

process.env.UGAT_DATA_DIR = (await import("fs")).mkdtempSync((await import("path")).join((await import("os")).tmpdir(), "ugat-routes-"));
const { app } = await import("./index.js");
const { citizenRoutes } = await import("./citizenRoutes.js");
const { problemRoutes } = await import("./problemRoutes.js");
const { actionRoutes } = await import("./actionRoutes.js");

const LAYERS = {
  shared: ["GET /api/health", "POST /api/login", "POST /api/logout", "GET /api/me", "POST /api/stream-ticket", "GET /api/stream", "GET /api/permissions"],
  citizen: ["POST /api/label", "POST /api/inbox/:id/correct", "GET /api/inbox", "GET /api/photo/:id", "POST /api/ingest", "POST /api/inbox/:id/resolve", "POST /api/inbox/:id/confirm", "GET /api/admin/inbox", "DELETE /api/admin/inbox", "POST /api/incidents"],
  problem: ["POST /api/explain", "POST /api/ask", "POST /api/suggest"],
};

const ROUTES = [
  "GET /api/health public",
  "POST /api/label permission:ai:use",
  "POST /api/explain permission:ai:use",
  "POST /api/ask permission:ai:use",
  "POST /api/suggest permission:ai:use",
  "POST /api/inbox/:id/correct permission:reports:correct",
  "GET /api/inbox permission:inbox:view",
  "GET /api/photo/:id permission:inbox:view",
  "POST /api/ingest citizen-limit",
  "POST /api/inbox/:id/resolve permission:inbox:resolve",
  "POST /api/inbox/:id/confirm permission:inbox:confirm",
  "GET /api/admin/inbox permission:admin:inbox",
  "DELETE /api/admin/inbox permission:inbox:clear",
  "POST /api/login public",
  "POST /api/logout public",
  "GET /api/me public",
  "POST /api/stream-ticket signed-in",
  "GET /api/stream public",
  "GET /api/permissions public",
  "GET /api/incidents permission:incidents:view",
  "GET /api/incidents/:id permission:incidents:view",
  "GET /api/incidents/:id/contact permission:data:contact",
  "POST /api/incidents citizen-limit",
  "POST /api/incidents/:id/verify permission:incidents:verify",
  "POST /api/incidents/:id/reject permission:incidents:verify",
  "POST /api/incidents/:id/dispatch permission:incidents:dispatch",
  "POST /api/incidents/:id/handoffs permission:incidents:handoff",
  "POST /api/incidents/:id/reassign permission:incidents:handoff",
  "POST /api/incidents/:id/handoffs/:hid/:decision permission:incidents:handoff",
  "POST /api/incidents/:id/severity permission:escalations:severity",
  "POST /api/incidents/:id/action permission:incidents:respond",
  "POST /api/incidents/:id/notes permission:incidents:respond",
  "GET /api/incidents/:id/photo permission:incidents:view",
  "GET /api/stations permission:stations:view",
  "POST /api/stations/:id/active permission:stations:manage",
  "POST /api/escalations permission:issues:escalate",
  "GET /api/escalations permission:escalations:view",
  "GET /api/escalations/:id permission:escalations:view",
  "POST /api/escalations/:id/status permission:escalations:update",
  "POST /api/escalations/:id/severity permission:escalations:severity",
  "GET /api/audit permission:audit:view"
];

const LAYER_OF = new Map([[citizenRoutes, "citizen"], [problemRoutes, "problem"], [actionRoutes, "action"]]);

function inventory() {
  const routes = [], middleware = [], layers = {};
  const walk = (stack, depth, layer) => {
    for (const l of stack) {
      if (l.route) {
        const guards = l.route.stack.map((s) => s.handle.guard).filter(Boolean);
        for (const m of Object.keys(l.route.methods)) {
          const key = `${m.toUpperCase()} ${l.route.path}`;
          routes.push(`${key} ${guards.join("+") || "public"}`);
          (layers[layer] ??= []).push(key);
        }
      } else if (l.handle?.stack) walk(l.handle.stack, depth + 1, LAYER_OF.get(l.handle) ?? "unknown");
      else middleware.push({ depth, name: l.name });
    }
  };
  walk(app._router.stack, 0, "shared");
  return { routes, middleware, layers };
}

describe("route and permission inventory", () => {
  const { routes, middleware, layers } = inventory();
  it("serves exactly the expected routes, each with its expected guard", () => {
    expect([...routes].sort()).toEqual([...ROUTES].sort());
  });
  it("registers each method and path once", () => {
    const keys = routes.map((r) => r.split(" ").slice(0, 2).join(" "));
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("applies auth, CORS and rate limiting once, in the main server only", () => {
    expect(middleware.every((m) => m.depth === 0)).toBe(true);
    expect(middleware.map((m) => m.name)).toEqual(["query", "expressInit", "jsonParser", "optionalAuth", "<anonymous>", "<anonymous>"]);
  });
  it("keeps sign-in, health and the live feed shared and places every other route in one layer", () => {
    expect(Object.keys(layers).sort()).toEqual(["action", "citizen", "problem", "shared"]);
    expect([...layers.shared].sort()).toEqual([...LAYERS.shared].sort());
    expect([...layers.citizen].sort()).toEqual([...LAYERS.citizen].sort());
    expect([...layers.problem].sort()).toEqual([...LAYERS.problem].sort());
    const placed = new Set([...LAYERS.shared, ...LAYERS.citizen, ...LAYERS.problem]);
    const rest = routes.map((r) => r.split(" ").slice(0, 2).join(" ")).filter((k) => !placed.has(k)).sort();
    expect([...layers.action].sort()).toEqual(rest);
    expect(rest.every((k) => /^(GET|POST) \/api\/(incidents\/|incidents$|stations|escalations|audit)/.test(k))).toBe(true);
  });
  it("guards every route except sign-in, health, permissions and the ticket-checked stream", () => {
    const open = routes.filter((r) => r.endsWith(" public")).map((r) => r.split(" ").slice(0, 2).join(" ")).sort();
    expect(open).toEqual(["GET /api/health", "GET /api/me", "GET /api/permissions", "GET /api/stream", "POST /api/login", "POST /api/logout"]);
  });
});
