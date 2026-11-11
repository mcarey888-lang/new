import { Router } from "express";
import pg from "pg";
import { requireAdminKey } from "../middlewares/requireAdminKey";
import { measurementBuildIdentity, measurementConfiguration, measurementSchemaReady,
  validateMeasurementProvider } from "../services/openaiMeasurementOperations";
import { cleanupMeasurement, scheduleMeasurementCleanup } from "../services/openaiMeasurementRetention";
import { logger } from "../lib/logger";

let pool: pg.Pool | undefined;
function operationsPool() {
  if (!process.env.DATABASE_URL) throw new Error("Measurement database unavailable");
  return pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL,
    max: 1, connectionTimeoutMillis: 1000, idleTimeoutMillis: 10_000,
    options: "-c statement_timeout=5000 -c search_path=public" });
}
export function createMeasurementAdminRouter(deps = {
  ready: () => measurementSchemaReady(operationsPool()),
  validate: () => validateMeasurementProvider(),
}) {
  const router = Router();
  router.use(requireAdminKey);
  router.get("/diagnostic", async (_req, res) => {
    let schema: "ready" | "missing_or_incompatible" | "unavailable" = "unavailable";
    try { schema = await deps.ready() ? "ready" : "missing_or_incompatible"; } catch {}
    res.set("Cache-Control", "no-store");
    res.json({ configuration: measurementConfiguration(), release: measurementBuildIdentity(),
      database: schema, attributionHandoff: "not_device_verified",
      providerDelivery: "not_verified", metric: "first_gross_paid_subscription_not_net_revenue" });
  });
  router.post("/validate-only", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ status: await deps.validate(), conversionsRecorded: false });
  });
  return router;
}
export default createMeasurementAdminRouter();
export function startMeasurementRetention() {
  return scheduleMeasurementCleanup(
    () => process.env.OPENAI_MEASUREMENT_RETENTION_ENABLED === "true",
    async () => {
      if (!await measurementSchemaReady(operationsPool())) throw new Error("Measurement schema unavailable");
      return cleanupMeasurement(operationsPool());
    },
    (status, count) => logger.info({ status, count }, "Optional measurement retention"),
  );
}
