export const fmt = (d) => d.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const pct = (v) => Math.round(v * 100) + "%";
