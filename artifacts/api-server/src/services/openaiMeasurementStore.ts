import type { Pool, PoolClient } from "pg";
import { emptyMeasurement, type MeasurementState } from "./openaiMeasurement";

/** No schema creation or reseeding at runtime. Missing migration fails closed. */
export function postgresMeasurementStore(pool: Pool) {
  return {
    async locked<T>(owner: string, run: (state: MeasurementState, save: () => Promise<void>,
      claim: (key: string) => Promise<boolean>) => Promise<T>,
      guard?: (state: MeasurementState, client: PoolClient) => Promise<void>) {
      const client = await pool.connect();
      let discard = false;
      try {
        await client.query("BEGIN");
        // Share the existing erasure authority without waiting on a CRUD
        // connection or racing a deleted account back into measurement.
        const lock = await client.query(
          "SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS acquired", [`erasure:${owner}`]);
        if (lock.rows[0]?.acquired !== true) throw new Error("Measurement unavailable");
        const erasure = await client.query("SELECT 1 FROM privacy_deletion_jobs WHERE owner_user_id=$1", [owner]);
        if (erasure.rows.length) throw new Error("Measurement unavailable");
        await client.query(`INSERT INTO openai_measurement (owner_user_id,state)
          VALUES ($1,$2) ON CONFLICT DO NOTHING`, [owner, JSON.stringify(emptyMeasurement())]);
        const result = await client.query("SELECT state FROM openai_measurement WHERE owner_user_id=$1 FOR UPDATE", [owner]);
        const state = result.rows[0].state as MeasurementState;
        await guard?.(state, client);
        const save = async () => {
          await client.query("UPDATE openai_measurement SET state=$2,updated_at=now() WHERE owner_user_id=$1",
            [owner, JSON.stringify(state)]);
        };
        const claim = async (key: string) => {
          const result = await client.query(`INSERT INTO openai_measurement_clicks (click_key,owner_user_id)
            VALUES ($1,$2) ON CONFLICT (click_key) DO UPDATE SET click_key=EXCLUDED.click_key
            WHERE openai_measurement_clicks.owner_user_id=EXCLUDED.owner_user_id RETURNING click_key`, [key, owner]);
          return result.rows.length === 1;
        };
        const value = await run(state, save, claim);
        await guard?.(state, client);
        await client.query("COMMIT");
        return value;
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { discard = true; }
        throw error;
      } finally { client.release(discard); }
    },
  };
}
