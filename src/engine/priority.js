export const PRIORITY_HIGH = [
  "emergency", "sos", "urgent",
  "hanggang tuhod", "hanggang bewang", "umaapaw", "lumulubog",
  "nasugatan", "injured", "may nasaktan", "nahulog", "nakuryente", "electrocut", "nalunod",
  "live wire", "nakabitin na wire", "nagkakabitil", "spark",
  "sunog", "fire", "nasusunog",
  "hindi makadaan", "hindi makatawid", "di makadaan", "di makatawid",
  "can't pass", "cannot pass", "can't cross", "cannot cross",
  "natumba", "bumigay", "collapse", "gumuguho",
  "na-trap", "natrap", "trapped",
];

export const PRIORITY_LOW = [
  "tanong lang", "just asking", "question lang", "maliit lang", "minor", "konting", "suggestion", "suhestiyon",
];

export const PRIORITIES = ["high", "medium", "low"];

export function priorityByKeywords(text, c) {
  const t = text.toLowerCase();
  if (PRIORITY_HIGH.some((w) => t.includes(w))) return "high";
  if (PRIORITY_LOW.some((w) => t.includes(w))) return "low";
  return c && c !== "other" ? "medium" : "low";
}
