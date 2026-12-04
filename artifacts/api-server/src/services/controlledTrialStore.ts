import type { Pool } from "pg";
import type { TrialStore } from "./controlledMeasurementTrial";
import { CONTROLLED_TRIAL_ROW, type ControlledTrialBox } from "./controlledTrialLifecycle";
import { postgresMeasurementStore } from "./openaiMeasurementStore";
import type { MeasurementState } from "./openaiMeasurement";

type TrialState = MeasurementState & { controlledAndroidTrial?: ControlledTrialBox };

/** No connection until called. The shared row lock serializes erasure, expiry,
 * enrollment and delivery reservations across API instances. The erasure ledger
 * is checked before mutation AND before COMMIT, including a first account bind.
 * No raw account ID is stored in the control row or returned by this query.
 */
export function controlledTrialStore(pool: Pool): TrialStore {
  return run => postgresMeasurementStore(pool).locked(CONTROLLED_TRIAL_ROW, async (state, save) => {
    const box = state as TrialState;
    box.controlledAndroidTrial ??= {};
    const result = await run(box.controlledAndroidTrial);
    // Save uses the same transaction as the pre-COMMIT erasure check.
    await save();
    return result;
  }, async (state, client) => {
    const owner = (state as TrialState).controlledAndroidTrial?.trial?.owner;
    if (owner) {
      const deleted = await client.query(`SELECT EXISTS (
        SELECT 1 FROM privacy_deletion_jobs
        WHERE encode(sha256(convert_to(owner_user_id,'UTF8')),'hex')=$1) AS deleting`, [owner]);
      if (deleted.rows[0]?.deleting !== false) throw new Error("Controlled trial unavailable");
    }
  });
}
