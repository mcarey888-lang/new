import express, { type Express, type Request, type Response, type NextFunction } from "express";
import { mountRequestBodyParsers } from "./lib/requestBodyParsers";
import cors from "cors";
import { isLoopbackCorsOrigin } from "./lib/corsPolicy.js";
import rateLimit from "express-rate-limit";
import { createExpeditionCatalogueLimiter, isExpeditionCatalogueRead } from "./middlewares/expeditionCatalogueRateLimit";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import router from "./routes";
import { verificationAdminAuthorization } from "./middlewares/verificationAdminAuthorization";
import measurementAdminRouter from "./routes/openai-measurement-admin";
import firstPartyReportRouter from "./routes/first-party-report";
import { logger } from "./lib/logger";
const app: Express = express();
// Operator-only diagnostics precede Clerk, erasure fencing and all data routers.
// These routes accept no user payload and use the existing trusted admin guard.
app.use("/api/admin/openai-measurement", measurementAdminRouter);
app.use("/api/admin/openai-measurement/first-party", firstPartyReportRouter);

app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// ── CORS ──────────────────────────────────────────────────────────────────────
const allowedOrigins = new Set<string>([
  "https://summitready.uk",
  "https://www.summitready.uk",
  ...(process.env.REPLIT_DOMAINS?.split(",").map(d => `https://${d.trim()}`) ?? []),
  ...(process.env.REPLIT_DEV_DOMAIN ? [`https://${process.env.REPLIT_DEV_DOMAIN}`] : []),
  ...(process.env.REPLIT_EXPO_DEV_DOMAIN ? [`https://${process.env.REPLIT_EXPO_DEV_DOMAIN}`] : []),
]);

/**
 * Whether an origin is one of ours, ignoring the port.
 *
 * REPLIT_DOMAINS gives a bare hostname, so the allow-list holds
 * "https://host" with no port. A browser sent to "https://host:8080" puts the
 * port in the Origin header, the exact-match lookup misses, and the request is
 * refused — on a development URL that is unmistakably the same deployment.
 *
 * This cost an afternoon. The page itself loaded, because a document GET sends
 * no Origin at all; only the fetch calls carried one, so drawing a route
 * failed while the map around it looked perfectly healthy.
 *
 * Only the port is forgiven, and only for a scheme and host already on the
 * list, so nothing new is let in.
 */
function isAllowedOrigin(origin: string): boolean {
  if (allowedOrigins.has(origin)) return true;
  let host: string;
  let protocol: string;
  try {
    const url = new URL(origin);
    host = url.hostname;
    protocol = url.protocol;
  } catch {
    return false;
  }
  for (const allowed of allowedOrigins) {
    try {
      const a = new URL(allowed);
      if (a.hostname === host && a.protocol === protocol) return true;
    } catch { /* a malformed entry allows nothing */ }
  }
  return false;
}

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || isAllowedOrigin(origin) || isLoopbackCorsOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`CORS: origin not allowed — ${origin}`));
      }
    },
    credentials: true,
    exposedHeaders: ["Retry-After"],
  }),
);

/* A rejected origin reaches Express as a thrown error, and the default handler
   renders it as a 500 with a stack trace — so the server says "I am broken"
   when it means "I do not allow you". Callers cannot tell the two apart, and
   this one sent a route-drawing page chasing a fault that did not exist.
   The request is still refused; only the answer is honest about why. */
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof Error && err.message.startsWith("CORS: ")) {
    res.status(403).json({ error: "origin_not_allowed" });
    return;
  }
  next(err);
});

// ── Rate limiting ─────────────────────────────────────────────────────────────
const generalLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down." },
});
const expeditionCatalogueLimiter = createExpeditionCatalogueLimiter();

// Candidate galleries can request three protected crops per candidate at once.
// Keep them rate-limited, but do not let a gallery fill the budget used by
// admin manifest reads, actions, and the rest of the API.
const artworkImageLimiter = rateLimit({
  windowMs: 60_000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many artwork image requests. Please try again shortly." },
});
const artworkImagePath = /^\/artwork\/ui-assets\/candidates\/[^/]+\/v\d+\/(?:master|hero|card)$/;

// Map tiles are the same shape of problem as the artwork galleries above, and
// worse. One map view fetches dozens of tiles and a pan or zoom fetches
// hundreds, so on the shared 120-a-minute budget a few seconds of moving the
// map around leaves nothing for anything else — including /path-snap, which is
// then refused while the person is still tapping. Route drawing stops working
// and the map, which caused it, carries on looking fine.
const mapTilesLimiter = rateLimit({
  windowMs: 60_000,
  max: 1500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many map tile requests. Please try again shortly." },
});

// Browse searches, thumbnail fan-out, and hero requests need independent
// budgets. One failing image/hero loop must not make normal searches return 429.
const catalogueSearchLimiter = rateLimit({
  windowMs: 60_000, max: 90, standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many searches. Please wait a moment and try again." },
});
const mountainImageLimiter = rateLimit({
  windowMs: 60_000, max: 600, standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many mountain image requests. Please try again shortly." },
});
const mountainHeroLimiter = rateLimit({
  windowMs: 60_000, max: 30, standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many mountain hero requests. Please try again shortly." },
});

// Strict limit for AI/expensive endpoints (OpenAI cost protection).
const aiLimiter = rateLimit({
  windowMs: 60_000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many AI requests. Please wait a moment and try again." },
});
// These development review endpoints are DB/evidence operations, never AI.
// Keep their control/read budget separate from expensive admin verification.
const routeReviewLimiter = rateLimit({
  windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many route review requests. Please wait a moment and try again." },
});

app.use("/api", (req, res, next) => {
  // Opening a saved catalogue expedition is a DB read, not AI generation.
  // Asset/background fan-out must not exhaust its request budget.
  if (isExpeditionCatalogueRead(req.method, req.path)) {
    return expeditionCatalogueLimiter(req, res, next);
  }
  if (req.method === "GET" && artworkImagePath.test(req.path)) {
    return artworkImageLimiter(req, res, next);
  }
  if (req.method === "GET" && req.path === "/mountain-image") {
    return mountainImageLimiter(req, res, next);
  }
  if (req.method === "GET" && req.path === "/mountain-discovery") {
    return catalogueSearchLimiter(req, res, next);
  }
  if (req.method === "POST" && /^\/artwork\/mountains\/[^/]+\/request-hero$/.test(req.path)) {
    return mountainHeroLimiter(req, res, next);
  }
  // Summit pins ride the map budget: the map asks for them on every pan, for
  // the same reason and at the same rate as tiles.
  if (req.method === "GET" && req.path === "/summits") {
    return mapTilesLimiter(req, res, next);
  }
  if (req.method === "GET" && req.path.startsWith("/map-tiles/")) {
    // OS tiles already have the independent 6,000/IP and 24,000/global budget.
    // Applying the browsing limiter here would break 4,000-tile route downloads.
    if (req.path.startsWith("/map-tiles/os-outdoor/")) return next();
    return mapTilesLimiter(req, res, next);
  }
  return generalLimiter(req, res, next);
});

// AI-backed routes
app.use("/api/coach-assessment",             aiLimiter);
app.use("/api/coach-ask",                    aiLimiter);
app.use("/api/alpine-assessment",            aiLimiter);
app.use("/api/mountain-lookup",              aiLimiter);
app.use("/api/mountain-discovery/ai",        aiLimiter);
app.use("/api/hills-lookup",                 aiLimiter);
app.use("/api/hills-search",                 aiLimiter);
app.use("/api/hills-unified",                aiLimiter);
app.use("/api/adjust-plan",                  aiLimiter);
app.use("/api/hill-detail",                  aiLimiter);
app.use("/api/directions/lookup",            aiLimiter);
app.use("/api/directions/parking-options",   aiLimiter);
app.use("/api/directions/verify",            aiLimiter);
app.use("/api/trail-start",                  aiLimiter);
app.use("/api/mountain-verification-test",   aiLimiter);
app.use("/api/admin", (req, res, next) => {
  if (req.path === "/route-reviews" || req.path.startsWith("/route-reviews/"))
    return routeReviewLimiter(req, res, next);
  return aiLimiter(req, res, next);
});
app.use("/api/virtual-expedition",           aiLimiter);
app.use("/api/artwork/generate",             aiLimiter);
app.use("/api/artwork/bulk",                 aiLimiter);
app.use("/api/atlas/generate",               aiLimiter);
app.use("/api/atlas/bulk",                   aiLimiter);

// ── Clerk auth — parses JWT from Authorization header for all routes ──────────
// requireAuth() is applied per-router in routes/index.ts for protected routes.
app.use("/api", verificationAdminAuthorization);
app.use(clerkMiddleware());

mountRequestBodyParsers(app);
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
