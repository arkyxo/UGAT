export const ROLES = ["admin", "executive", "operator", "dept", "station"];

const A = "admin", E = "executive", O = "operator", D = "dept", S = "station";

export const PERMISSIONS = {
  "dashboard:view": [E, O],
  "inbox:view": [E, O],
  "admin:inbox": [A],
  "events:all": [A],
  "inbox:confirm": [A, O],
  "inbox:resolve": [A, O],
  "inbox:clear": [A],
  "ai:use": [E, O],
  "issues:escalate": [E, O],
  "escalations:view": [A, E, O, D],
  "escalations:update": [A, E, D],
  "escalations:severity": [A, E, O],
  "reports:correct": [A, O],
  "incidents:view": [A, E, O, S],
  "incidents:verify": [A, E, O],
  "incidents:dispatch": [A, E, O],
  "incidents:respond": [A, E, O, S],
  "incidents:handoff": [A, E, O, S],
  "stations:view": [A, E, O, S],
  "stations:manage": [A, O],
  "audit:view": [A, E],
  "data:evidence": [A, E, O, D, S],
  "data:identity": [A, O],
  "data:contact": [A, O],
  "data:gps_exact": [A, O, S],
};

export const hasPermission = (user, permission) => Boolean(user) && (PERMISSIONS[permission] ?? []).includes(user.role);

export const permissionsFor = (user) => Object.keys(PERMISSIONS).filter((p) => hasPermission(user, p));

export const withPermissions = (user) => (user ? { ...user, permissions: permissionsFor(user) } : null);

export const requirePermission = (permission) => Object.assign((req, res, next) => {
  if (!req.user) return res.status(401).json({ error: req.authError ?? "sign_in_required" });
  if (!hasPermission(req.user, permission)) return res.status(403).json({ error: "forbidden" });
  next();
}, { guard: `permission:${permission}` });

export const canAccessStation = (user, stationId) => Boolean(user) && (user.role !== S || (stationId != null && user.stationId === Number(stationId)));

export const canAccessDepartment = (user, department) => Boolean(user) && (user.role !== D || user.dept === department);

export function canWatch(user, audience) {
  if (!user) return false;
  if (audience === "all") return hasPermission(user, "events:all");
  if (user.role === A) return true;
  if (audience === "operators") return [O, E].includes(user.role);
  if (audience.startsWith("station:")) return user.role === O || (user.role === S && audience === `station:${user.stationId}`);
  if (audience.startsWith("dept:")) return [O, E].includes(user.role) || (user.role === D && audience === `dept:${user.dept}`);
  return false;
}

const PHONE = /(?:\+?63|0)\s?9\d{2}[\s-]?\d{3}[\s-]?\d{4}/g;
export const maskPhones = (text) => (text == null ? text : String(text).replace(PHONE, "[phone hidden]"));

export const roundCoord = (v) => (v == null || !Number.isFinite(Number(v)) ? v : Math.round(Number(v) * 1e4) / 1e4);
