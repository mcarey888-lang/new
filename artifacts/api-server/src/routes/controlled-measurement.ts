import { Router, type Request, type RequestHandler } from "express";
import { timingSafeEqual } from "node:crypto";
import { getAuth, clerkClient } from "@clerk/express";
import rateLimit from "express-rate-limit";
import pg from "pg";
import { z } from "zod";
import { OperateControlledTrialBody, ApproveControlledTrialBody, ConfirmControlledTrialInstallBody } from "@workspace/api-zod";
import { requireAdminKey } from "../middlewares/requireAdminKey";
import { receiptSchema } from "./openai-measurement";
import { postgresMeasurementStore } from "../services/openaiMeasurementStore";
import { createControlledTrial, CONTROLLED_PROVIDER_ROUTE_REVIEWED, TRIAL_ROW,
  type Trial, type TrialStore } from "../services/controlledMeasurementTrial";
import { createControlledTrialTransport } from "../services/controlledTrialTransport";

type Service = ReturnType<typeof createControlledTrial>;
const inputSchema = OperateControlledTrialBody.strict();
const approvalSchema = ApproveControlledTrialBody.extend({ minutes: z.number().int().min(1).max(60) }).strict();
const installSchema = ConfirmControlledTrialInstallBody.extend({
  installSeenInAppsFlyer: z.literal(true), attributionSeenInAppsFlyer: z.literal(true),
}).strict();
const products = new Set(["summit_ready_expeditions_annual:annual-base",
  "summit_ready_expeditions_monthly:monthly-base", "summit_ready_premium_annual:annual-base",
  "summit_ready_premium_monthly:monthly-base"]);
export function createControlledTrialRouter(d: {
  enabled(): boolean; service: Service; admin: RequestHandler;
  auth(req: Request): { owner: string | null; session: string | null };
  webhookSecret(): string | undefined;
}) {
  const router = Router();
  const available: RequestHandler = (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!d.enabled()) { res.sendStatus(404); return; }
    next();
  };
  router.post("/admin/controlled-measurement/trial", available, d.admin, async (req, res) => {
    const parsed = approvalSchema.safeParse(req.body);
    if (!parsed.success) { res.sendStatus(400); return; }
    try { res.json(await d.service.approve(parsed.data)); }
    catch { res.status(503).json({ status: "trial_unavailable" }); }
  });
  router.get("/admin/controlled-measurement/install", available, d.admin, async (_req, res) => {
    try { res.json(await d.service.inspectInstall()); }
    catch { res.status(503).json({ status: "trial_unavailable" }); }
  });
  router.post("/admin/controlled-measurement/install", available, d.admin, async (req, res) => {
    const parsed = installSchema.safeParse(req.body);
    if (!parsed.success) { res.sendStatus(400); return; }
    try { res.json(await d.service.confirmInstall(parsed.data)); }
    catch { res.status(503).json({ status: "trial_unavailable" }); }
  });
  router.post("/controlled-measurement/trial", available, rateLimit({ windowMs: 60_000, limit: 40,
    standardHeaders: "draft-8", legacyHeaders: false }), async (req, res) => {
    const parsed = inputSchema.safeParse(req.body);
    if (!parsed.success) { res.sendStatus(400); return; }
    const input = parsed.data;
    const identity = d.auth(req);
    const context = { deviceProof: input.deviceProof, build: input.build, ...identity };
    const controller = new AbortController();
    const close = () => { if (!res.writableEnded) controller.abort(); };
    res.on("close", close);
    try {
      const result = input.action === "bind_sdk"
        ? await d.service.bindSDK(context, input.uid ?? "", input.os ?? "")
        : await d.service.operate(context, input.action,
          input.openai !== undefined && input.reddit !== undefined
            ? { openai: input.openai, reddit: input.reddit } : undefined, controller.signal);
      res.json(result);
    } catch { res.status(503).json({ status: "trial_unavailable" }); }
    finally { res.off("close", close); }
  });
  router.post("/controlled-measurement/receipt", available, async (req, res) => {
    const expected = d.webhookSecret(), actual = req.get("authorization");
    if (!expected || expected.length < 32 || !actual ||
        Buffer.byteLength(expected) !== Buffer.byteLength(actual) ||
        !timingSafeEqual(Buffer.from(expected), Buffer.from(actual))) { res.sendStatus(401); return; }
    const parsed = receiptSchema.safeParse(req.body?.event);
    if (!parsed.success) { res.sendStatus(400); return; }
    try { res.json({ status: await d.service.sandboxReceipt(parsed.data, "appddabe2ce2e", products) }); }
    catch { res.status(503).json({ status: "trial_unavailable" }); }
  });
  return router;
}

// Enrollment is empty until the owner explicitly approves a commitment using
// the existing admin credential. Nothing reads credentials or opens a DB at import.
let pool: pg.Pool | undefined;
const enabled = () => process.env.CONTROLLED_MEASUREMENT_SERVICE_ENABLED === "true";
const store: TrialStore = run => {
  if (!enabled()) throw new Error("Trial disabled");
  pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1,
    connectionTimeoutMillis: 1000, idleTimeoutMillis: 10_000,
    options: "-c statement_timeout=8000 -c search_path=public" });
  return postgresMeasurementStore(pool).locked(TRIAL_ROW, async (state, save) => {
    const box = state as typeof state & { controlledAndroidTrial?: { trial?: Trial } };
    box.controlledAndroidTrial ??= {};
    const result = await run(box.controlledAndroidTrial);
    await save();
    return result;
  });
};
const config = () => ({
  reviewed: CONTROLLED_PROVIDER_ROUTE_REVIEWED,
  // Intentionally unapproved: these must come from a reviewed integration and
  // allowance inventory, NOT guessed from the two intended partner names.
  integrations: [] as string[], inventoryExpiresAt: 0, allowanceExpiresAt: 0,
  devKey: CONTROLLED_PROVIDER_ROUTE_REVIEWED ? process.env.APPSFLYER_DEV_KEY : undefined,
});
const service = createControlledTrial({
  now: Date.now, store, config,
  accountCreatedAt: async owner => (await clerkClient.users.getUser(owner)).createdAt,
  send: createControlledTrialTransport({ now: Date.now, config,
    key: () => process.env.APPSFLYER_S2S_KEY, post: (url, init) => fetch(url, init) }),
});
export default createControlledTrialRouter({ enabled, service, admin: requireAdminKey,
  auth: req => { const a = getAuth(req); return { owner: a.userId, session: a.sessionId }; },
  webhookSecret: () => process.env.APPSFLYER_RC_WEBHOOK_AUTH,
});
