export const VERDICTS = {
  checking: { cls: "muted", label: "Checking..." },
  likely_real: { cls: "ok", label: "Likely real" },
  needs_review: { cls: "warn", label: "Needs review" },
  likely_fake: { cls: "err", label: "Likely fake" },
};

const distance = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

export function reportVerdict(item) {
  const strong = [], weak = [], good = [];
  if (item.real === "no") strong.push(item.realReason ? `Text: ${item.realReason}` : "Text does not look like a real report");
  else if (item.real === "yes") good.push("Text reads as a real report");

  const p = item.photo;
  let pending = item.via === "pending";
  if (p) {
    const ai = p.ai ?? {}, g = p.gpsCheck ?? {};
    if (ai.status === "pending" || g.status === "pending") pending = true;
    if (p.duplicateOf) strong.push(`Same photo as report #${p.duplicateOf.id}`);
    if (ai.screen === "yes") strong.push("Photo looks like a picture of a screen");
    if (ai.generated === "yes") strong.push("Photo looks AI-generated or edited");
    const away = g.status === "far" || g.status === "not_found";
    if (ai.matches === "no" && away) strong.push("Photo does not show the reported problem and was not taken at the typed place");
    else if (ai.matches === "no") weak.push("Photo may not show the reported problem");
    else if (ai.matches === "yes" && ai.screen !== "yes" && ai.generated !== "yes") good.push("Photo matches the report");
    if (g.status === "far") weak.push(`Photo taken ${distance(g.meters)} from the typed place`);
    else if (g.status === "not_found") weak.push("Typed place not found near the photo GPS");
    else if (g.status === "near") good.push("Photo taken at the typed place");
  }

  if (strong.length) return { level: "likely_fake", reasons: [...strong, ...weak] };
  if (pending) return { level: "checking", reasons: [] };
  if (weak.length) return { level: "needs_review", reasons: weak };
  if (item.real === "yes" && (!p || good.includes("Photo matches the report"))) {
    return { level: "likely_real", reasons: p ? good : [...good, "No photo attached"] };
  }
  return { level: "needs_review", reasons: good.length ? good : ["Not enough evidence to decide"] };
}
