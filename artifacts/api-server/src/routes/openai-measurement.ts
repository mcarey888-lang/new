import { Router, type Request, type Response } from "express";
import { timingSafeEqual } from "node:crypto";
import { getAuth, clerkClient } from "@clerk/express";
import pg from "pg";
import { z } from "zod";
import { createOpenAIMeasurement, OPENAI_MEASUREMENT_RELEASE_VERIFIED, type Boundary } from "../services/openaiMeasurement";
import { postgresMeasurementStore } from "../services/openaiMeasurementStore";

export const intakeSchema = z.object({
  action: z.enum(["grant", "withdraw", "lifecycle"]),
  generation: z.string().uuid(),
  choiceAt: z.number().int().positive(),
  consentVersion: z.literal("openai-android-v1").optional(),
  oppref: z.string().min(1).max(1024).optional(),
  installedAt: z.number().int().positive().optional(),
}).strict();
// Whitelist fields; never forward/store RevenueCat subscriber attributes or raw payloads.
export const receiptSchema = z.object({
  id: z.string().min(1).max(200), app_id: z.string().min(1).max(200),
  app_user_id: z.string().regex(/^user_[A-Za-z0-9]+$/),
  type: z.string().max(64), environment: z.string().max(32), store: z.string().max(32),
  product_id: z.string().max(200), transaction_id: z.string().min(1).max(256),
  purchased_at_ms: z.number().int(), event_timestamp_ms: z.number().int(),
  period_type: z.string().max(32).default(""),
  price_in_purchased_currency: z.number().finite().nullish().transform(value => value ?? 0),
  currency: z.string().max(3).nullish().transform(value => value ?? ""),
  is_trial_conversion: z.boolean().optional(), is_family_share: z.boolean().optional(),
  offer_code: z.string().max(200).nullable().optional(),
  original_app_user_id: z.string().max(256).optional(),
  aliases: z.array(z.string().max(256)).max(100).optional(),
});
function secretMatches(provided: string | undefined, expected: string | undefined) {
  if (!provided || !expected || expected.length < 32) return false;
  const a = Buffer.from(provided), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function measurementEnabled() {
  return OPENAI_MEASUREMENT_RELEASE_VERIFIED &&
    process.env.OPENAI_MEASUREMENT_ENABLED === "true" &&
    !!process.env.OPENAI_ADS_PIXEL_ID && !!process.env.OPENAI_ADS_CAPI_KEY &&
    !!process.env.OPENAI_ADS_RC_APP_ID && !!process.env.OPENAI_ADS_PRODUCTS &&
    (process.env.OPENAI_ADS_RC_WEBHOOK_AUTH?.length ?? 0) >= 32;
}
export function createMeasurementRouter(b: Boundary, auth = (req: Request) => getAuth(req).userId,
  webhookSecret = () => process.env.OPENAI_ADS_RC_WEBHOOK_AUTH) {
  const router = Router();
  const measurement = createOpenAIMeasurement(b);
  router.post("/openai-measurement", async (req: Request, res: Response) => {
    if (!b.enabled()) { res.sendStatus(404); return; }
    const owner = auth(req);
    if (!owner) { res.sendStatus(401); return; }
    const parsed = intakeSchema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: "Invalid measurement request" }); return; }
    try {
      const status = await measurement.intake(owner, parsed.data);
      res.status(status === "denied" ? 403 : 202).json({ status });
    } catch {
      // Never log references, tokens, customer details or nested provider errors.
      res.status(503).json({ error: "Optional measurement unavailable" });
    }
  });
  router.post("/openai-measurement/revenuecat", async (req, res) => {
    if (!b.enabled()) { res.sendStatus(404); return; }
    if (!secretMatches(req.get("authorization"), webhookSecret())) { res.sendStatus(401); return; }
    const parsed = receiptSchema.safeParse(req.body?.event);
    if (!parsed.success) { res.sendStatus(400); return; }
    try {
      const status = await measurement.receipt(parsed.data.app_user_id, parsed.data);
      // RevenueCat requires exactly 200, including permanently ignored receipts
      // and duplicates. A mid-request disable is not a processed receipt.
      if (status === "disabled") { res.sendStatus(503); return; }
      res.sendStatus(200);
    } catch { res.sendStatus(503); } // Provider retry is safe; stable milestone IDs.
  });
  return router;
}
let measurementPool: pg.Pool | undefined;
const store = {
  locked: (<T>(...args: Parameters<ReturnType<typeof postgresMeasurementStore>["locked"]>) => {
    // Never contend for the app's CRUD pool. No socket/pool is created while disabled.
    measurementPool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL,
      max: 1, connectionTimeoutMillis: 1000, idleTimeoutMillis: 10_000,
      options: "-c statement_timeout=8000 -c search_path=public" });
    return postgresMeasurementStore(measurementPool).locked(...args) as Promise<T>;
  }) as ReturnType<typeof postgresMeasurementStore>["locked"],
};
const boundary: Boundary = {
  ...store, enabled: measurementEnabled, now: Date.now,
  appId: process.env.OPENAI_ADS_RC_APP_ID ?? "",
  products: new Set((process.env.OPENAI_ADS_PRODUCTS ?? "").split(",").filter(Boolean)),
  userCreatedAt: async owner => (await clerkClient.users.getUser(owner)).createdAt,
  async send(event) {
    if (!measurementEnabled()) throw new Error("Measurement disabled");
    const pixel = process.env.OPENAI_ADS_PIXEL_ID!;
    const response = await fetch(`https://bzr.openai.com/v1/events?pid=${encodeURIComponent(pixel)}`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_ADS_CAPI_KEY}` },
      body: JSON.stringify({ integration_source: "summitready_android", events: [event] }),
    });
    if (!response.ok) throw new Error("Optional delivery failed");
  },
};
export default createMeasurementRouter(boundary);
