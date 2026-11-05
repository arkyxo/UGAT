import { collection, auditEvent } from "./db.js";
import { callModel, hasKey } from "./llm.js";
import { escalationPrompt } from "./prompts.js";
import { publish } from "./events.js";
import { DEPARTMENTS, userStore } from "./seed.js";
import { CONCEPTS } from "../src/engine/lexicon.js";
import { createVerifiedIncident } from "./emergency.js";
import { canAccessDepartment, maskPhones } from "./permissions.js";

export const escalations = collection("escalations", { nextId: 0, items: [] });

export const ESC_STATUSES = ["notified", "acknowledged", "in_progress", "resolved", "reopened"];
export const ESC_TRANSITIONS = {
  notified: ["acknowledged", "in_progress", "resolved"],
  acknowledged: ["in_progress", "resolved"],
  in_progress: ["resolved"],
  resolved: ["reopened"],
  reopened: ["acknowledged", "in_progress", "resolved"],
};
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
export const publicEscalation = (e) => ({
  ...e,
  ref: ref(e.id),
  departmentName: DEPARTMENTS[e.department] ?? e.department,
  sampleReports: (e.sampleReports ?? []).map((r) => ({ ...r, text: maskPhones(r.text) })),
  resolutions: e.resolutions ?? [],
  reopenings: e.reopenings ?? [],
});
const brief = (e) => ({ id: e.id, ref: ref(e.id), status: e.status, department: e.department });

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
    const parsed = parseEscalation(reply);
    return { ...fallback, ...Object.fromEntries(Object.entries(parsed).filter(([, v]) => v)), severity: fallback.severity, aiProposedSeverity: parsed.severity, via: "ai" };
  } catch (e) {
    console.error(`Escalation assessment fell back to keywords: ${e.message}`);
    return fallback;
  }
}

export async function createEscalation({ c, a, reports, createdBy = "analyst" }) {
  const ai = await assessEscalation({ c, a, reports });
  const department = CONCEPT_DEPARTMENT[c] ?? ai.department ?? "admin";
  const roster = await userStore.all();
  const routingSeverity = ai.severity;
  const targets = assigneesFor(routingSeverity, department, roster);
  const esc = await escalations.add({
    c, a,
    problem: CONCEPTS[c] ?? c,
    reportCount: reports.length,
    returns: reports.filter((r, i) => reports.slice(0, i).some((p) => p.resolvedAt && p.resolvedAt < r.date)).length,
    sampleReports: reports.slice(-5).map((r) => ({ id: r.id, text: String(r.text).slice(0, 200) })),
    summary: ai.summary,
    severity: routingSeverity,
    aiProposedSeverity: ai.aiProposedSeverity ?? null,
    approvedSeverity: null,
    routingSeverity,
    severityStatus: ai.aiProposedSeverity ? "pending_approval" : "keyword_only",
    severityReview: null,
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

  publish("operators", "escalation.new", { escalation: brief(esc) });
  publish("all", "escalation.new", { escalation: brief(esc) });
  publish(`dept:${department}`, "escalation.new", { escalation: brief(esc) });
  return publicEscalation(await escalations.get(esc.id));
}

export async function escalationsFor(user) {
  return (await escalations.all()).filter((e) => canAccessDepartment(user, e.department)).map(publicEscalation);
}

export async function getEscalation(id) {
  const e = await escalations.get(Number(id));
  return e ? publicEscalation(e) : null;
}

export async function updateEscalation(id, user, { status, note = "" }) {
  if (!ESC_STATUSES.includes(status)) return { error: "bad_status" };
  const text = String(note ?? "").trim().slice(0, 300);
  if (status === "reopened" && !text) return { error: "reason_required" };
  const roster = status === "reopened" ? await userStore.all() : [];
  const now = new Date().toISOString();
  const out = await escalations.mutate(Number(id), (e) => {
    if (!canAccessDepartment(user, e.department)) return { error: "forbidden" };
    if (!(ESC_TRANSITIONS[e.status] ?? []).includes(status)) return { error: "bad_state", detail: `cannot move from ${e.status} to ${status}` };
    const patch = { status, updates: [...(e.updates ?? []), { at: now, by: user.username, status, note: text }] };
    if (status === "resolved") {
      patch.resolutions = [...(e.resolutions ?? []), { round: (e.reopenings?.length ?? 0) + 1, at: now, by: user.username, note: text }];
    }
    if (status === "reopened") {
      const targets = assigneesFor(e.severity, e.department, roster).map((u) => u.username);
      patch.reopenings = [...(e.reopenings ?? []), { at: now, by: user.username, reason: text, previousResolution: e.resolutions?.at(-1) ?? null, notified: targets }];
      patch.notified = [...new Set([...(e.notified ?? []), ...targets])];
    }
    return { patch };
  });
  if (out.error) return out;
  const e = out.item;
  await auditEvent(`escalation.${status}`, user.username, ref(e.id), { note: text, from: e.updates.at(-2)?.status ?? null });
  publish("operators", "escalation.update", { escalation: brief(e) });
  publish("all", "escalation.update", { escalation: brief(e) });
  publish(`dept:${e.department}`, "escalation.update", { escalation: brief(e) });
  return { escalation: publicEscalation(e) };
}

export const SEVERITY_DECISIONS = ["approve", "override", "reject"];

export async function reviewSeverity(id, user, { decision, severity, reason = "" }) {
  if (!SEVERITY_DECISIONS.includes(decision)) return { error: "bad_decision" };
  const why = String(reason ?? "").trim().slice(0, 300);
  if (decision !== "approve" && !why) return { error: "reason_required" };
  if (decision === "override" && !ESC_SEVERITIES.includes(severity)) return { error: "bad_status", detail: "severity must be low, medium, high or critical" };
  const now = new Date().toISOString();
  const roster = await userStore.all();
  const out = await escalations.mutate(Number(id), (e) => {
    if (e.severityStatus !== "pending_approval") return { error: "bad_state", detail: `severity is ${e.severityStatus ?? "not reviewable"}` };
    const approved = decision === "approve" ? e.aiProposedSeverity : decision === "override" ? severity : null;
    const routing = approved ?? e.routingSeverity;
    const targets = assigneesFor(routing, e.department, roster).map((u) => u.username);
    return { patch: {
      approvedSeverity: approved,
      routingSeverity: routing,
      severity: routing,
      severityStatus: decision === "approve" ? "approved" : decision === "override" ? "overridden" : "rejected",
      severityReview: { decision, aiProposedSeverity: e.aiProposedSeverity, approvedSeverity: approved, previousRoutingSeverity: e.routingSeverity, by: user.username, at: now, reason: why || null },
      notified: [...new Set([...(e.notified ?? []), ...targets])],
    } };
  });
  if (out.error) return out;
  const e = out.item;
  await auditEvent(`escalation.severity_${e.severityStatus}`, user.username, ref(e.id), { aiProposedSeverity: e.aiProposedSeverity, approvedSeverity: e.approvedSeverity, routingSeverity: e.routingSeverity, reason: why || null });
  publish("operators", "escalation.update", { escalation: brief(e) });
  publish(`dept:${e.department}`, "escalation.update", { escalation: brief(e) });
  return { escalation: publicEscalation(e) };
}
