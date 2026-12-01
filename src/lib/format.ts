const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function ago(d: Date, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - +d) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60); if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60); if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
export const fmtDay = (d: Date, precision: string = "day") =>
  precision === "month" ? `${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}` : `${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
export const fmtTime = (d: Date) =>
  `${fmtDay(d)}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;

export const STATUS_LABEL: Record<string, [string, string]> = {
  PROPOSED: ["Proposed", ""], ANNOUNCED: ["Announced", "blue"], UNDER_REVIEW: ["Under Review", "amber"], APPROVED: ["Approved", "cyan"],
  IMPLEMENTED: ["Implemented", "green"], SUSPENDED: ["Suspended", "red"], WITHDRAWN: ["Withdrawn", "red"]
};
/** Small flag-chip backgrounds (local SVG assets). Prefer `flagChipStyle` from NationFlag when possible. */
export const FLAGS: Record<string, string> = {
  US: "center / cover no-repeat url(/flags/us.svg)",
  RU: "center / cover no-repeat url(/flags/ru.svg)",
  IN: "center / cover no-repeat url(/flags/in.svg)"
};
