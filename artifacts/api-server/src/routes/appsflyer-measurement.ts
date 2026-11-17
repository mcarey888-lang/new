import { Router, type Request } from "express";
import { timingSafeEqual } from "node:crypto";
import { clerkClient, getAuth } from "@clerk/express";
import pg from "pg";
import { z } from "zod";
import { ConfirmAppsFlyerMeasurementBody, ConfirmAppsFlyerMeasurementResponse } from "@workspace/api-zod";
import { appsFlyerStore, createAppsFlyerMeasurement, APPSFLYER_RELEASE_VERIFIED,
  type AppsFlyerBoundary } from "../services/appsFlyerPreparation";
import { receiptSchema } from "./openai-measurement";
import type { AppsFlyerEvent } from "../services/appsFlyerState";
import { disabledAppsFlyerS2SSender } from "../services/appsFlyerS2S";

// Orval currently emits integer DTOs as number validators; preserve its
// contract and explicitly enforce safe integer inputs at the paid-fact boundary.
export const appsFlyerConsentSchema = ConfirmAppsFlyerMeasurementBody.extend({
  choiceAt: z.number().int().positive(),
  installedAt: z.number().int().positive().optional(),
}).strict();

/** No provider sender or attribution API: the MMP attributes SDK events. This
 * authenticates business facts only; the response is NOT proof of attribution.
 * Reservations commit before returning; lost responses are not retried. */
export function createAppsFlyerRouter(
  b: Omit<AppsFlyerBoundary, "send" | "verifiedInstall"> & { send?: AppsFlyerBoundary["send"] },
  auth: (req: Request) => string | null | undefined = req => getAuth(req).userId,
  webhookSecret: () => string | undefined = () => undefined,
) {
  const router = Router();
  const path = b.purpose === "reddit" ? "/reddit-measurement" : "/appsflyer-measurement";
  const schema = appsFlyerConsentSchema.extend({ consentVersion: z.literal(
    b.purpose === "reddit" ? "appsflyer-reddit-android-v1" : "appsflyer-openai-android-v1") });
  router.post(path, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (!b.enabled()) { res.sendStatus(404); return; }
    const owner = auth(req);
    if (!owner) { res.sendStatus(401); return; }
    // Legacy Reddit denials may narrow existing grants, never widen them.
    const body = b.purpose === "reddit" && req.body?.allowed === false &&
      req.body?.consentVersion === "reddit-android-v1"
      ? { ...req.body, consentVersion: "appsflyer-reddit-android-v1" } : req.body;
    const input = schema.safeParse(body);
    if (!input.success) { res.sendStatus(400); return; }
    const abort = new AbortController();
    const closed = () => { if (!res.writableEnded) abort.abort(); };
    res.on("close", closed);
    const events: AppsFlyerEvent[] = [];
    const service = createAppsFlyerMeasurement({ ...b, delivery: b.delivery ?? "sdk",
      verifiedInstall: async () => null,
      // The service invokes this only AFTER reservation and privacy-check
      // commits succeed. Never replace it with a transaction-local sender.
      send: b.delivery === "s2s" ? b.send ?? disabledAppsFlyerS2SSender(b.purpose ?? "openai")
        : async (_uid, event) => { events.push(event); },
    });
    try {
      const status = await service.confirm(owner, input.data,
        () => !abort.signal.aborted, abort.signal);
      if (status === "disabled") { res.sendStatus(503); return; }
      // Even an accepted response is only an at-most-once SDK authorization.
      res.status(status === "denied" ? 403 : 200).json(ConfirmAppsFlyerMeasurementResponse.parse({
        status, generation: input.data.generation,
        attribution: "mmp-decides", issuedAt: b.now(),
        events: status === "accepted" ? events.map(sdkEvent) : [],
      }));
    } catch { res.status(503).json({ error: "Optional measurement unavailable" }); }
    finally { res.off("close", closed); }
  });
  router.post(`${path}/revenuecat`, async (req, res) => {
    if (!b.enabled()) { res.sendStatus(404); return; }
    const expected = webhookSecret(), provided = req.get("authorization");
    if (!expected || expected.length < 32 || !provided ||
        Buffer.byteLength(expected) !== Buffer.byteLength(provided) ||
        !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))) {
      res.sendStatus(401); return;
    }
    const input = receiptSchema.safeParse(req.body?.event);
    if (!input.success) { res.sendStatus(400); return; }
    try {
      const service = createAppsFlyerMeasurement({ ...b, delivery: b.delivery ?? "sdk",
        verifiedInstall: async () => null,
        send: b.delivery === "s2s" ? b.send ?? disabledAppsFlyerS2SSender(b.purpose ?? "openai")
          : async () => { throw new Error("Webhook cannot deliver"); } });
      const status = await service.receipt(input.data.app_user_id, input.data, true);
      if (b.delivery === "s2s" && status === "accepted") {
        // A replay after a lost response can safely flush unattempted facts.
        // Failed/uncertain provider attempts are committed and never resent.
        const flushed = await service.flush(input.data.app_user_id, () => true, new AbortController().signal);
        if (flushed === "unavailable") { res.sendStatus(503); return; }
      }
      res.sendStatus(status === "disabled" ? 503 : 200);
    } catch { res.sendStatus(503); }
  });
  return router;
}

function sdkEvent(e: AppsFlyerEvent) {
  return { id: e.id, name: e.name, occurredAt: e.at,
    ...(e.name === "sr_first_paid" ? { revenue: e.revenue, currency: e.currency, product: e.product } : {}) };
}

// The source lock is false. No env switch alone can activate this route, start
// a pool, read a credential or contact Clerk/provider. SDK events also remain
// all-sharing-blocked on the device until a separately reviewed activation.
export function appsFlyerDeliveryEnabled() {
  return APPSFLYER_RELEASE_VERIFIED &&
    process.env.APPSFLYER_MEASUREMENT_ENABLED === "true";
}
let pool: pg.Pool | undefined;
const boundary = {
  delivery: "s2s" as const,
  enabled: appsFlyerDeliveryEnabled, now: Date.now,
  revenueCatApp: "appddabe2ce2e",
  products: new Set(["summit_ready_expeditions_annual:annual-base",
    "summit_ready_expeditions_monthly:monthly-base", "summit_ready_premium_annual:annual-base",
    "summit_ready_premium_monthly:monthly-base"]),
  locked: (<T>(...args: Parameters<ReturnType<typeof appsFlyerStore>["locked"]>) => {
    if (!appsFlyerDeliveryEnabled()) throw new Error("Measurement disabled");
    pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1,
      connectionTimeoutMillis: 1000, idleTimeoutMillis: 10_000,
      options: "-c statement_timeout=8000 -c search_path=public" });
    return appsFlyerStore(pool).locked(...args) as Promise<T>;
  }) as ReturnType<typeof appsFlyerStore>["locked"],
  userCreatedAt: async (owner: string) => (await clerkClient.users.getUser(owner)).createdAt,
};
export default createAppsFlyerRouter(boundary, undefined,
  () => process.env.APPSFLYER_RC_WEBHOOK_AUTH);
