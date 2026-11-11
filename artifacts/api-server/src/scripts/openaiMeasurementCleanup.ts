import pg from "pg";
import { cleanupMeasurement } from "../services/openaiMeasurementRetention";
import { measurementSchemaReady } from "../services/openaiMeasurementOperations";

/** Optional durable scheduler entrypoint. Not installed/scheduled by this change.
 * Same approved backend resource settings; never automatic DDL or fallback.
 * A process outside the autoscaled API can enforce cleanup while API is asleep.
 */
export async function runScheduledMeasurementCleanup(env = process.env) {
  if (env.OPENAI_MEASUREMENT_RETENTION_ENABLED !== "true") return { status: "disabled", compacted: 0 };
  if (!env.DATABASE_URL) throw new Error("Measurement retention configuration unavailable");
  const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 1,
    connectionTimeoutMillis: 1000, options: "-c statement_timeout=5000 -c search_path=public" });
  try {
    if (!await measurementSchemaReady(pool)) throw new Error("Measurement schema unavailable");
    // At most 100 per invocation; schedule frequency must fit measured backlog.
    return { status: "ok", compacted: await cleanupMeasurement(pool) };
  } finally { await pool.end(); }
}

// This file is a standalone build entry, never imported by the ordinary API.
runScheduledMeasurementCleanup().then(
  result => console.log(JSON.stringify(result)),
  () => { console.error("Measurement retention unavailable"); process.exitCode = 1; },
);
