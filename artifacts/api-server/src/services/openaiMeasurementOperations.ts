import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { OPENAI_MEASUREMENT_RELEASE_VERIFIED } from "./openaiMeasurement";

declare const __MEASUREMENT_BUILD__: { revision: string | null; dirty: boolean | null };
export function measurementBuildIdentity() {
  return typeof __MEASUREMENT_BUILD__ === "undefined"
    ? { revision: null, dirty: null, provenance: "unbundled" }
    : { ...__MEASUREMENT_BUILD__, provenance: "build-time-local-git-not-provider-attestation" };
}
const configKeys = ["OPENAI_ADS_PIXEL_ID", "OPENAI_ADS_CAPI_KEY",
  "OPENAI_ADS_RC_WEBHOOK_AUTH", "OPENAI_ADS_RC_APP_ID", "OPENAI_ADS_PRODUCTS"] as const;
export function measurementConfiguration(env: NodeJS.ProcessEnv = process.env) {
  return {
    // Read only after the existing admin guard. Never include credential material.
    appsFlyerCredentials: {
      APPSFLYER_DEV_KEY: !!env.APPSFLYER_DEV_KEY,
      APPSFLYER_S2S_KEY: !!env.APPSFLYER_S2S_KEY,
      APPSFLYER_RC_WEBHOOK_AUTH: !!env.APPSFLYER_RC_WEBHOOK_AUTH,
      receiptAuthorizationMinimumLengthMet: (env.APPSFLYER_RC_WEBHOOK_AUTH?.length ?? 0) >= 32,
    },
    transmissionSourceLockOff: !OPENAI_MEASUREMENT_RELEASE_VERIFIED,
    configured: Object.fromEntries(configKeys.map(key => [key, !!env[key]?.trim()])),
    webhookAuthorizationValidLength: (env.OPENAI_ADS_RC_WEBHOOK_AUTH?.length ?? 0) >= 32,
    retentionScheduled: env.OPENAI_MEASUREMENT_RETENTION_ENABLED === "true",
    validationOnlyEnabled: env.OPENAI_ADS_VALIDATE_ONLY_ENABLED === "true",
  };
}

/** Metadata only. Does not select customers, create tables or run migrations.
 * Also checks unique keys: table presence alone is not readiness.
 */
export async function measurementSchemaReady(pool: Pool): Promise<boolean> {
  const result = await pool.query(`SELECT
    EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.openai_measurement')
      AND attname='owner_user_id' AND atttypid='text'::regtype AND NOT attisdropped) AND
    EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.openai_measurement')
      AND attname='state' AND atttypid='jsonb'::regtype AND attnotnull AND NOT attisdropped) AND
    EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.openai_measurement')
      AND attname='updated_at' AND atttypid='timestamptz'::regtype AND attnotnull AND NOT attisdropped) AND
    EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.openai_measurement_clicks')
      AND attname='owner_user_id' AND atttypid='text'::regtype AND NOT attisdropped) AND
    EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.openai_measurement_clicks')
      AND attname='click_key' AND atttypid='text'::regtype AND NOT attisdropped) AND
    EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.openai_measurement')
      AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (owner_user_id)') AND
    EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.openai_measurement_clicks')
      AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (click_key)') AND
    EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid=to_regclass('public.privacy_deletion_jobs')
      AND attname='owner_user_id' AND atttypid='text'::regtype AND NOT attisdropped) AND
    NOT EXISTS (SELECT 1 FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p
      WHERE has_table_privilege(current_user,to_regclass('public.openai_measurement'),p) IS NOT TRUE
        OR has_table_privilege(current_user,to_regclass('public.openai_measurement_clicks'),p) IS NOT TRUE) AND
    has_table_privilege(current_user,to_regclass('public.privacy_deletion_jobs'),'SELECT') AS ready`);
  return result.rows[0]?.ready === true;
}

/** NO caller-supplied event, owner, reference, URL or validate_only flag.
 * This cannot invoke the conversion delivery boundary. Provider documentation
 * specifies validate_only:true validates without saving conversions.
 */
export async function validateMeasurementProvider(
  env: NodeJS.ProcessEnv = process.env, request: typeof fetch = fetch, now = Date.now(),
): Promise<"disabled" | "missing_configuration" | "validated_only" | "rejected" | "unavailable"> {
  if (env.OPENAI_ADS_VALIDATE_ONLY_ENABLED !== "true") return "disabled";
  if (!env.OPENAI_ADS_PIXEL_ID?.trim() || !env.OPENAI_ADS_CAPI_KEY?.trim()) return "missing_configuration";
  try {
    const response = await request(
      `https://bzr.openai.com/v1/events?pid=${encodeURIComponent(env.OPENAI_ADS_PIXEL_ID)}`, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.OPENAI_ADS_CAPI_KEY}` },
        body: JSON.stringify({
          validate_only: true, integration_source: "summitready_android",
          events: [{ id: `validation_only_${randomUUID()}`, type: "app_installed",
            timestamp_ms: now, action_source: "mobile_app", opt_out: true,
            data: { type: "customer_action" } }],
        }),
      });
    // Never return/log provider bodies, identifiers or credentials.
    return response.ok ? "validated_only" : "rejected";
  } catch { return "unavailable"; }
}
