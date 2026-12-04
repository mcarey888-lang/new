import type { Pool } from "pg";
import type { MeasurementState } from "./openaiMeasurement";
import { retireAppsFlyer, type AppsFlyerState } from "./appsFlyerState";
import { cleanupControlledTrial, CONTROLLED_TRIAL_ROW, type ControlledTrialBox } from "./controlledTrialLifecycle";

export const ATTRIBUTION_RETENTION_MS = 90 * 86400_000;
export const CLEANUP_INTERVAL_MS = 6 * 3600_000;

/** Compact tombstones are deliberately retained until account erasure.
 * Deleting choice ordering / milestone keys would permit stale consent replay
 * and duplicate acquisition. No click text, payload or transaction list survives.
 */
export function compactMeasurement(state: MeasurementState): void {
  retireAppsFlyer(state as MeasurementState & { appsFlyer?: AppsFlyerState });
  retireAppsFlyer({ appsFlyer: (state as MeasurementState & { reddit?: AppsFlyerState }).reddit });
  state.consent = false;
  state.retired = true;
  delete state.oppref;
  delete state.installedAt;
  state.blockedTransactions = [];
  state.paymentSuppressed = true;
  for (const item of state.events) {
    if (item.status === "pending") item.status = "cancelled";
    delete item.payload;
  }
}

export function attributionExpired(state: MeasurementState, now: number): boolean {
  return state.installedAt !== undefined &&
    state.installedAt <= now - ATTRIBUTION_RETENTION_MS;
}

/** One bounded transaction; row locks and the SAME erasure advisory lock as
 * intake/deletion prevent races. Never DDL or remove deduplication claims.
 * SKIP LOCKED avoids delaying purchases/deletions; next tick retries busy rows.
 */
export async function cleanupMeasurement(pool: Pool, now = Date.now()): Promise<number> {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    let count = 0;
    const controlled = await client.query(
      "SELECT state FROM openai_measurement WHERE owner_user_id=$1 FOR UPDATE SKIP LOCKED",
      [CONTROLLED_TRIAL_ROW]);
    const controlState = controlled.rows[0]?.state as
      { controlledAndroidTrial?: ControlledTrialBox } | undefined;
    if (controlState?.controlledAndroidTrial && cleanupControlledTrial(controlState.controlledAndroidTrial, now)) {
      await client.query("UPDATE openai_measurement SET state=$2,updated_at=now() WHERE owner_user_id=$1",
        [CONTROLLED_TRIAL_ROW, JSON.stringify(controlState)]);
      count++;
    }
    const rows = await client.query(
      `SELECT owner_user_id,state FROM openai_measurement
       WHERE owner_user_id <> $3 AND COALESCE(state->>'retired','false') <> 'true'
       AND (updated_at < $1 OR
         CASE WHEN jsonb_typeof(state->'installedAt')='number'
         THEN (state->>'installedAt')::numeric <= $2 ELSE false END OR
         CASE WHEN jsonb_typeof(state->'appsFlyer'->'installedAt')='number'
         THEN (state->'appsFlyer'->>'installedAt')::numeric <= $2 ELSE false END OR
         CASE WHEN jsonb_typeof(state->'reddit'->'installedAt')='number'
         THEN (state->'reddit'->>'installedAt')::numeric <= $2 ELSE false END)
       ORDER BY updated_at LIMIT 100 FOR UPDATE SKIP LOCKED`,
      [new Date(now - ATTRIBUTION_RETENTION_MS), now - ATTRIBUTION_RETENTION_MS, CONTROLLED_TRIAL_ROW]);
    for (const row of rows.rows) {
      const lock = await client.query(
        "SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired",
        [`erasure:${row.owner_user_id}`]);
      if (!lock.rows[0]?.acquired) continue;
      compactMeasurement(row.state);
      await client.query(
        "UPDATE openai_measurement SET state=$2,updated_at=now() WHERE owner_user_id=$1",
        [row.owner_user_id, JSON.stringify(row.state)]);
      count++;
    }
    await client.query("COMMIT");
    return count;
  } catch {
    try { await client.query("ROLLBACK"); } catch { discard = true; }
    throw new Error("Measurement cleanup unavailable");
  } finally { client.release(discard); }
}

/** Explicit, independent opt-in; no socket or timer until enabled. No overlap,
 * no retry loop, unref timer and only aggregate/sanitized results.
 */
export function scheduleMeasurementCleanup(
  enabled: () => boolean, run: () => Promise<number>,
  report: (status: "ok" | "unavailable", count?: number) => void,
  intervalMs = CLEANUP_INTERVAL_MS,
) {
  if (!enabled()) return () => {};
  let busy = false;
  const tick = async () => {
    if (busy || !enabled()) return;
    busy = true;
    try { report("ok", await run()); } catch { report("unavailable"); }
    finally { busy = false; }
  };
  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref?.();
  void tick();
  return () => clearInterval(timer);
}
