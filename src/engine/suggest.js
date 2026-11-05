const SUGGESTIONS = {
  flood: (a) => `Declog and inspect the drainage serving ${a}. If flooding keeps returning, consider re-lining or enlarging the pipe, regrading the road, or setting a pre-rainy-season clearing schedule.`,
  drain: (a) => `Clear the drain at ${a} and check for silt or collapsed sections. Recurring clogs may call for a larger culvert or a regular clearing schedule.`,
  pothole: (a) => `Apply a proper asphalt patch at ${a}. If it keeps reopening, check the road base and nearby drainage — standing water usually undermines the patch.`,
  light: (a) => `Replace the lamp and test the circuit at ${a}. Repeat failures usually mean a line or panel fault rather than another burnt bulb.`,
  garbage: (a) => `Set or enforce a collection schedule at ${a}. Recurring pile-ups often mean the pickup point or timing no longer fits the area.`,
  noise: (a) => `Identify the recurring source at ${a} and mediate or enforce the noise ordinance. Repeated reports suggest a one-off warning has not worked.`,
  dogs: (a) => `Coordinate impounding or a vaccination round at ${a}. Recurring strays may call for an owner-responsibility or registration drive.`,
  sign: (a) => `Replace the signage at ${a} and inspect the post and mounting. Repeat damage may mean poor placement or a structural problem.`,
};

export const suggestFor = (c, a) =>
  (SUGGESTIONS[c] ?? ((x) => `Inspect the site at ${x}, resolve the immediate cause, and schedule a follow-up visit to confirm the problem stays fixed.`))(a);

const ABBREVIATION = /\b(?:St|Str|Ave|Av|Blvd|Rd|Hwy|Brgy|Bgy|Prk|Sto|Sta|Cor|Dr|Mr|Mrs|Ms|Engr|Hon|Gen|No|Jr|Sr|Mt|vs|e\.g|i\.e)\.$/i;

export function splitSteps(text) {
  const steps = [];
  let cur = "";
  for (const part of String(text ?? "").trim().split(/(?<=[.!?])\s+/)) {
    cur = cur ? `${cur} ${part}` : part;
    if (!ABBREVIATION.test(cur)) { steps.push(cur); cur = ""; }
  }
  if (cur) steps.push(cur);
  return steps.filter(Boolean);
}
