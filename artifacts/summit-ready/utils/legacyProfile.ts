import {
  calculateLegacyStats, reconcileLegacyActivities,
  type GpsLegacyOuting, type LegacyOuting,
} from "@workspace/mountain-legacy";
import { monthlyGain } from "./elevationBankHero";

/** Same personal-history authority as Legacy. Never add the Bank ledger to it. */
export function legacyProfile(outings: readonly LegacyOuting[], records: readonly GpsLegacyOuting[], now = new Date()) {
  const gps = reconcileLegacyActivities(records);
  const stats = calculateLegacyStats(outings, gps);
  const monthly = monthlyGain([], 12, now).map((bucket, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    // Retain every identity even outside the bucket: a linked memory must not
    // reappear as manual gain simply because its GPS date is outside this month.
    const manual = outings.map((o): LegacyOuting => ({
      ...o, gain: (o.date.precision === "day" || o.date.precision === "month") && o.date.value.slice(0, 7) === key
        ? o.gain : { source: "unknown" },
    }));
    const recorded = gps.map(g => ({
      ...g, ascentM: g.datePrecision !== "unknown" && /^\d{4}-\d{2}-\d{2}/.test(g.date) && g.date.slice(0, 7) === key
        ? g.ascentM : null,
    }));
    return { ...bucket, ascentM: calculateLegacyStats(manual, recorded).combinedM };
  });
  const start = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const period = `${start.toLocaleDateString("en-GB", { month: "short", year: "numeric" })} – ${now.toLocaleDateString("en-GB", { month: "short", year: "numeric" })}`;
  return { stats, monthly, period };
}

/** Read only the current owner's existing library. Malformed/missing differs
 * from a successfully read empty library. Completion never implies a summit. */
export function completedExpeditions(raw: string | null): number | null {
  if (raw === null) return 0;
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== "string"
      || !["saved", "active", "complete"].includes(row.expeditionStatus))) return null;
    return new Set(rows.filter(row => row.expeditionStatus === "complete").map(row => row.id)).size;
  } catch { return null; }
}
