import { collection, auditEvent } from "./db.js";
import { callModel, hasKey } from "./llm.js";
import { escalationPrompt } from "./prompts.js";
import { publish } from "./events.js";
import { DEPARTMENTS, userStore } from "./seed.js";
import { CONCEPTS } from "../src/engine/lexicon.js";
import { createVerifiedIncident } from "./emergency.js";

export const escalations = collection("escalations", { nextId: 0, items: [] });

export const ESC_STATUSES = ["notified", "acknowledged", "in_progress", "resolved"];
export const ESC_SEVERITIES = ["low", "medium", "high", "critical"];

export const CONCEPT_DEPARTMENT = {
  fire: "public_safety",
  flood: "infrastructure",
  drain: "infrastructure",
  light: "infrastructure",
  pothole: "infrastructure",
  sign: "infrastructure",
  garbage: "sanitation",
  noise: "peace_order",
  dogs: "peace_order",
};

const ESC_INCIDENT_TYPE = { fire: "fire", flood: "flood" };

const ref = (id) => `ESC-${String(id).padStart(4, "0")}`;
export const publicEscalation = (e) => ({ ...e, ref: ref(e.id), departmentName: DEPARTMENTS[e.department] ?? e.department });

export function parseEscalation(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("No JSON object in reply");
  const o = JSON.parse(text.slice(start, end + 1));
  return {
    summary: typeof o.summary === "string" ? o.summary.slice(0, 300) : "",
    severity: ESC_SEVERITIES.includes(String(o.severity).toLowerCase()) ? String(o.severity).toLowerCase() : "medium",
    reason: typeof o.reason === "string" ? o.reason.slice(0, 120) : "",
    department: DEPARTMENTS[o.department] ? o.department : null,
    resolution: typeof o.resolution === "string" ? o.resolution.slice(0, 300) : "",
  };
}

export function assigneesFor(severity, department, users) {
  const deptUsers = users.filter((u) => u.role === "dept" && u.dept === department);
  const head = deptUsers.filter((u) => u.rank === "head");
  const sup = deptUsers.filter((u) => u.rank === "supervisor");
  const execs = users.filter((u) => u.role === "executive" || u.role === "admin");
  switch (severity) {
    case "critical": return [...head, ...execs];
    case "high": return head.length ? head : deptUsers;
    case "medium": return sup.length ? sup : head;
    default: return deptUsers.length ? deptUsers : execs;
  }
}

async function assessEscalation({ c, a, reports }) {
  const problem = CONCEPTS[c] ?? c;
  const fallback = {
    summary: `${problem} at ${a} returned after being resolved.`,
    severity: c === "fire" ? "high" : "medium",
    reason: "returned after resolution",
    department: null,
    resolution: "Assign field staff to inspect the recurring problem.",
    via: "keywords",
  };
  if (!hasKey()) return fallback;
  try {
    const departments = Object.entries(DEPARTMENTS).map(([k, v]) => `${k} = ${v}`).join("; ");
    const slim = reports.slice(-12).map((r) => ({
      date: typeof r.date === "string" ? r.date.slice(0, 10) : new Date(r.date).toISOString().slice(0, 10),
      text: String(r.text).slice(0, 200),
      resolved: r.resolvedAt ? String(r.resolvedAt).slice(0, 10) : null,
    }));
    const reply = await callModel(escalationPrompt({ problem, place: a, reports: slim, departments }), 400);
    return { ...parseEscalation(reply), via: "ai" };
  } catch (e) {
    console.error(`Escalation assessment fell back to keywords: ${e.message}`);
    return fallback;
  }
}

export async function createEscalation({ c, a, reports, createdBy = "analyst" }) {
  const ai = await assessEscalation({ c, a, reports });
  const department = ai.department ?? CONCEPT_DEPARTMENT[c] ?? "admin";
  const roster = await userStore.all();
  const targets = assigneesFor(ai.severity, department, roster);
  const esc = await escalations.add({
    c, a,
    problem: CONCEPTS[c] ?? c,
    reportCount: reports.length,
    returns: reports.filter((r, i) => reports.slice(0, i).some((p) => p.resolvedAt && p.resolvedAt < r.date)).length,
    sampleReports: reports.slice(-5).map((r) => ({ id: r.id, text: String(r.text).slice(0, 200) })),
    summary: ai.summary,
    severity: ai.severity,
    reason: ai.reason,
    department,
    resolution: ai.resolution,
    via: ai.via,
    status: "notified",
    notified: targets.map((u) => u.username),
    assigneeLabel: targets.map((u) => u.name).join(", ") || DEPARTMENTS[department],
    createdBy,
    createdAt: new Date().toISOString(),
    updates: [{ at: new Date().toISOString(), by: createdBy, status: "notified", note: `Escalated to ${DEPARTMENTS[department]}` }],
  });
  await auditEvent("escalation.created", createdBy, ref(esc.id), { severity: esc.severity, department, notified: esc.notified });

  try {
    const inc = await createVerifiedIncident({
      type: ESC_INCIDENT_TYPE[c] ?? "other",
      severity: esc.severity,
      summary: esc.summary,
      text: `Recurring ${esc.problem} at ${a} — ${esc.reportCount} report(s), returned ${esc.returns} time(s) after resolution. ${esc.summary} Suggested action: ${esc.resolution}`,
      address: a,
      source: "escalation",
      escRef: ref(esc.id),
      user: { username: createdBy },
    });
    await escalations.update(esc.id, { incidentRef: inc.ref, incidentId: inc.id, incidentStation: inc.stationName ?? null });
  } catch (e) {
    console.error(`Escalation dispatch to responders failed: ${e.message}`);
  }

  const pub = publicEscalation(esc);
  publish("operators", "escalation.new", { escalation: pub });
  publish("all", "escalation.new", { escalation: pub });
  publish(`dept:${department}`, "escalation.new", { escalation: pub });
  return pub;
}

export async function escalationsFor(user) {
  const all = (await escalations.all()).map(publicEscalation);
  if (user?.role === "dept") return all.filter((e) => e.department === user.dept);
  if (user?.role === "station") return [];
  return all;
}

export async function getEscalation(id) {
  const e = await escalations.get(Number(id));
  return e ? publicEscalation(e) : null;
}

export async function updateEscalation(id, user, { status, note = "" }) {
  const e = await escalations.get(Number(id));
  if (!e) return { error: "not_found" };
  if (!ESC_STATUSES.includes(status)) return { error: "bad_status" };
  const allowed = user.role === "admin" || user.role === "executive"
    || (user.role === "dept" && user.dept === e.department);
  if (!allowed) return { error: "forbidden" };
  const order = ESC_STATUSES.indexOf(status), cur = ESC_STATUSES.indexOf(e.status);
  if (order < cur) return { error: "bad_state", detail: "status cannot move backwards" };
  const updated = await escalations.update(e.id, {
    status,
    updates: [...e.updates, { at: new Date().toISOString(), by: user.username, status, note: String(note).slice(0, 300) }],
  });
  await auditEvent(`escalation.${status}`, user.username, ref(e.id), { note });
  const pub = publicEscalation(updated);
  publish("operators", "escalation.update", { escalation: pub });
  publish("all", "escalation.update", { escalation: pub });
  publish(`dept:${e.department}`, "escalation.update", { escalation: pub });
  return { escalation: pub };
}
