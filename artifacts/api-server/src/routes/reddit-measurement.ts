import { Router, type Request } from "express";
import { timingSafeEqual } from "node:crypto";
import { clerkClient, getAuth } from "@clerk/express";
import pg from "pg";
import { z } from "zod";
import { ConfirmRedditMeasurementBody } from "@workspace/api-zod";
import { appsFlyerStore } from "../services/appsFlyerPreparation";
import { createRedditMeasurement, REDDIT_MEASUREMENT_RELEASE_VERIFIED, type RedditBoundary } from "../services/redditMeasurement";
import { receiptSchema } from "./openai-measurement";
import { createAppsFlyerRouter } from "./appsflyer-measurement";
import { disabledAppsFlyerS2SSender } from "../services/appsFlyerS2S";

const consentSchema = ConfirmRedditMeasurementBody.extend({
  choiceAt: z.number().int().positive(),
  installedAt: z.number().int().positive().optional(),
}).strict();
export function createRedditMeasurementRouter(
  b: RedditBoundary,
  auth: (req: Request) => string | null | undefined = req => getAuth(req).userId,
  secret: () => string | undefined = () => undefined,
) {
  const router = Router(), service = createRedditMeasurement(b);
  router.post("/reddit-measurement", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!b.enabled()) { res.sendStatus(404); return; }
    const owner = auth(req);
    if (!owner) { res.sendStatus(401); return; }
    const input = consentSchema.safeParse(req.body);
    if (!input.success) { res.sendStatus(400); return; }
    const abort = new AbortController();
    const close = () => { if (!res.writableEnded) abort.abort(); };
    res.on("close", close);
    try {
      const status = await service.confirm(owner, input.data, () => !abort.signal.aborted, abort.signal);
      res.status(status === "denied" ? 403 : status === "disabled" || status === "unavailable" ? 503 : 200)
        .json({ status });
    } catch { res.status(503).json({ error: "Optional measurement unavailable" }); }
    finally { res.off("close", close); }
  });
  router.post("/reddit-measurement/revenuecat", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!b.enabled()) { res.sendStatus(404); return; }
    const expected = secret(), provided = req.get("authorization");
    if (!expected || expected.length < 32 || !provided ||
        Buffer.byteLength(expected) !== Buffer.byteLength(provided) ||
        !timingSafeEqual(Buffer.from(expected), Buffer.from(provided))) {
      res.sendStatus(401); return;
    }
    const receipt = receiptSchema.safeParse(req.body?.event);
    if (!receipt.success) { res.sendStatus(400); return; }
    try {
      const status = await service.receipt(receipt.data.app_user_id, receipt.data, true);
      res.sendStatus(status === "disabled" ? 503 : 200);
    } catch { res.sendStatus(503); }
  });
  return router;
}
export function redditMeasurementEnabled() {
  return REDDIT_MEASUREMENT_RELEASE_VERIFIED && process.env.REDDIT_MEASUREMENT_ENABLED === "true";
}
let pool: pg.Pool | undefined;
const boundary: RedditBoundary = {
  enabled: redditMeasurementEnabled, now: Date.now, revenueCatApp: "appddabe2ce2e",
  products: new Set(["summit_ready_expeditions_annual:annual-base", "summit_ready_expeditions_monthly:monthly-base",
    "summit_ready_premium_annual:annual-base", "summit_ready_premium_monthly:monthly-base"]),
  locked: async (owner, run) => {
    if (!redditMeasurementEnabled()) throw new Error("Measurement disabled");
    pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1,
      connectionTimeoutMillis: 1000, idleTimeoutMillis: 10_000,
      options: "-c statement_timeout=8000 -c search_path=public" });
    return appsFlyerStore(pool, "reddit").locked(owner, run);
  },
  // No client UID/media-source hint becomes verified attribution. A separately
  // reviewed supported provider proof is required before activation.
  verifiedInstall: async () => null,
  userCreatedAt: async owner => (await clerkClient.users.getUser(owner)).createdAt,
  send: async () => { throw new Error("Reddit provider delivery not verified"); },
};
// Retain the legacy factory for its reviewed fail-closed behavior/tests. The
// mounted preparation uses the same S2S path as ChatGPT, with its OWN purpose,
// store namespace and hard-false release lock. Legacy grants are not migrated.
export default createAppsFlyerRouter({ ...boundary, delivery: "s2s", purpose: "reddit",
  send: disabledAppsFlyerS2SSender("reddit") },
  req => getAuth(req).userId,
  () => process.env.REDDIT_REVENUECAT_WEBHOOK_SECRET);
