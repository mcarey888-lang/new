/** Pure helpers for the Mountain Legacy form, detail and conflict review. */
import type { LegacyOuting } from "@workspace/mountain-legacy";
import { formatLegacyDate, formatMetres } from "./legacyModel";

export type FormSnapshot = {
  peakIds: string[]; precision: string; year: string; month: string; day: string;
  gainKnown: string; gain: string; pickedRouteId: string | null; distance: string; route: string; notes: string; photos: string[];
};

export function snapshotKey(s: FormSnapshot): string {
  return JSON.stringify({ ...s, peakIds: [...s.peakIds].sort() });
}

/** A new form with preselected peaks counts as dirty; an untouched edit does not. */
export function isFormDirty(current: FormSnapshot, baseline: FormSnapshot, isNew: boolean): boolean {
  if (isNew && current.peakIds.length > 0) return true;
  return snapshotKey(current) !== snapshotKey(baseline);
}

function gainText(o: LegacyOuting): string {
  return o.gain.source === "unknown" ? "Not known" : `${formatMetres(o.gain.metres)} ${o.gain.source === "manual" ? "(you recorded)" : "(route estimate)"}`;
}

export type ConflictRow = { field: string; mine: string; server: string };

/** Plain-language field differences between this device and the server copy. */
export function conflictChanges(local: LegacyOuting, server: LegacyOuting | null): ConflictRow[] {
  if (!server) return [{ field: "Status", mine: local.deleted ? "Deleted" : "Kept", server: "No longer on the server" }];
  const status = (o: LegacyOuting) => o.deleted ? (o.mergedInto ? "Merged into another outing" : "Deleted") : "Kept";
  if (local.deleted || server.deleted) return [{ field: "Status", mine: status(local), server: status(server) }];
  const rows: ConflictRow[] = [];
  const add = (field: string, a: string, b: string) => { if (a !== b) rows.push({ field, mine: a, server: b }); };
  add("Summits", local.peaks.map(p => p.name).join(", "), server.peaks.map(p => p.name).join(", "));
  add("Date", formatLegacyDate(local.date), formatLegacyDate(server.date));
  add("Elevation gain", gainText(local), gainText(server));
  add("Distance", local.distanceKm != null ? `${local.distanceKm} km` : "Not given", server.distanceKm != null ? `${server.distanceKm} km` : "Not given");
  add("Route", local.route || "None", server.route || "None");
  if (local.notes !== server.notes) {
    let firstDifference = 0;
    while (firstDifference < Math.min(local.notes.length, server.notes.length)
      && local.notes[firstDifference] === server.notes[firstDifference]) firstDifference++;
    // Show the changed portion, not two identical truncated opening sentences.
    const start = Math.max(0, firstDifference - 30);
    const excerpt = (n: string) => !n ? "No notes"
      : `${start ? "…" : ""}${n.slice(start, start + 120)}${n.length > start + 120 ? "…" : ""}`;
    rows.push({ field: "Notes", mine: excerpt(local.notes), server: excerpt(server.notes) });
  }
  const lp = new Set(local.photos), sp = new Set(server.photos);
  const onlyMine = local.photos.filter(p => !sp.has(p)).length, onlyServer = server.photos.filter(p => !lp.has(p)).length;
  if (onlyMine || onlyServer) rows.push({ field: "Photos", mine: `${local.photos.length} photos${onlyMine ? `, ${onlyMine} only here` : ""}`, server: `${server.photos.length} photos${onlyServer ? `, ${onlyServer} only there` : ""}` });
  return rows;
}
