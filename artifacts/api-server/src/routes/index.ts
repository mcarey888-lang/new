import { privacyDeletionFence } from "../middlewares/privacyDeletionFence";
import { Router, type IRouter } from "express";
import healthRouter from "./health";
import weatherRouter from "./weather";
import mountainRouter from "./mountain";
import mountainDiscoveryRouter from "./mountain-discovery";
import mountainImageRouter from "./mountain-image";
import hillsRouter from "./hills";
import directionsRouter from "./directions";
import hillsUnifiedRouter from "./hills-unified";
import adjustPlanRouter from "./adjust-plan";
import coachRouter from "./coach";
import alpineRouter from "./alpine";
import trailRouteRouter from "./trail-route";
import trailMapImageRouter from "./trail-map-image";
import trailMapWebRouter from "./trail-map-web";
import hikeMapWebRouter from "./hike-map-web";
import routeMapWebRouter from "./route-map-web";
import mapTilesRouter from "./map-tiles";
import pathSnapRouter from "./path-snap";
import routeProfileRouter from "./route-profile";
import routeGpxRouter from "./route-gpx";
import plannedRoutesRouter from "./planned-routes";
import summitsRouter from "./summits";
import seededTrailsRouter from "./seeded-trails";
import trackedRoutesRouter from "./tracked-routes";
import recordedHikesRouter from "./recorded-hikes";
import activityCommunityRouter from "./activity-community";
import activityReviewRouter from "./activity-review";
import profileCoverRouter from "./profile-cover";
import demoLoadRouter from "./demo-load";
import mountainVerificationRouter from "./mountain-verification";
import hillSessionRouter from "./hill-session";
import hillVerificationAdminRouter from "./hill-verification-admin";
import userRouter from "./user";
import virtualExpeditionRouter from "./virtual-expedition";
import virtualExpeditionEngineRouter from "./virtual-expedition-engine";
import { signatureChallengesRouter } from "./signature-challenges";
import { expeditionAdminRouter } from "./expedition-admin";
import { routeReviewAdminRouter } from "./route-review-admin";
import { artworkRouter } from "./artwork";
import { atlasRouter } from "./atlas";
import redditConversionsRouter from "./reddit-conversions";
import redditMeasurementRouter from "./reddit-measurement";
import openaiMeasurementRouter from "./openai-measurement";
import appsFlyerMeasurementRouter from "./appsflyer-measurement";
import controlledMeasurementRouter from "./controlled-measurement";
import activitiesRouter from "./activities";
import exploreHikeCanonicalRouter from "./explore-hike-canonical";
import elevationBankRouter from "./elevation-bank";
import canonicalHistoryRouter from "./canonical-history";
import mountainLegacyRouter from "./mountain-legacy";
import canonicalRouteRecordsRouter, { canonicalRouteRecordsEnabled } from "./canonical-route-records";
import communityRouter from "./community";
import { requireAuth } from "../middlewares/requireAuth";
import { requireMembership } from "../middlewares/requireMembership";
import { membershipRouter } from "./membership";
import { requireAdminKey } from "../middlewares/requireAdminKey";
import { verificationAdminAuthorization } from "../middlewares/verificationAdminAuthorization";

const router: IRouter = Router();
router.use(verificationAdminAuthorization);
// Non-sensitive challenge for the existing internal admin-key interface.
router.get("/admin/access", requireAdminKey, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ authorized: true });
});

router.use(openaiMeasurementRouter);
router.use(appsFlyerMeasurementRouter);
router.use(privacyDeletionFence);
router.use(mountainLegacyRouter);
router.use(controlledMeasurementRouter);
router.use(membershipRouter);
// Keep personal recording, history, safety and public catalogue browsing free.
router.use(["/coach-assessment", "/coach-ask", "/adjust-plan", "/alpine-assessment"], requireMembership("training"));
router.use("/virtual-expedition", requireMembership("expedition"));

// ── Public routes (no auth required) ─────────────────────────────────────────
router.use(healthRouter);
router.use(weatherRouter);
router.use(redditConversionsRouter);
router.use(redditMeasurementRouter);
router.use(mountainRouter);
router.use(mountainDiscoveryRouter);
router.use(mountainImageRouter);
router.use(hillsRouter);
router.use(directionsRouter);
router.use(hillsUnifiedRouter);
router.use(adjustPlanRouter);
router.use(coachRouter);
router.use(alpineRouter);
router.use(trailRouteRouter);
router.use(trailMapImageRouter);
router.use(trailMapWebRouter);
router.use(hikeMapWebRouter);
router.use(routeMapWebRouter);
// Satellite tiles for the route map. Public because the page it serves is
// public — see the abuse note in map-tiles.ts before this leaves development.
router.use(mapTilesRouter);
router.use(pathSnapRouter);
router.use(routeProfileRouter);
router.use(routeGpxRouter);
router.use(summitsRouter);
router.use(seededTrailsRouter);
router.use(demoLoadRouter);
router.use(virtualExpeditionRouter);
router.use(virtualExpeditionEngineRouter);
router.use(signatureChallengesRouter);
router.use(expeditionAdminRouter);
router.use(routeReviewAdminRouter);
router.use("/artwork", artworkRouter);
router.use("/atlas", atlasRouter);

// ── Auth-required routes ──────────────────────────────────────────────────────
// Community checks getAuth(req).userId in every handler, including image reads.
// Mount before the broad requireAuth() routers so anonymous requests receive
// a JSON 401 rather than Clerk's browser redirect to the app root.
router.use(communityRouter);
router.use(profileCoverRouter);
router.use(activityCommunityRouter);
router.use(activityReviewRouter);

// trackedRoutesRouter handles its own per-method auth (DELETE requires auth +
// ownership; GET/POST are public). Auth is enforced inside the router.
router.use(trackedRoutesRouter);
router.use(recordedHikesRouter);

// Hill sessions and tracking data belong to a user — require auth.
// The mobile app (only caller) provides a Clerk JWT in the Authorization header.
// An API caller must get JSON, not a browser sign-in redirect. Scope the
// middleware to these paths so it cannot intercept unrelated router requests.
router.use("/planned-routes", requireAuth({ json: true }));
router.use(plannedRoutesRouter);
router.use("/hill-session", requireAuth({ json: true }), hillSessionRouter);
router.use("/activities", requireAuth({ json: true }));
router.use(activitiesRouter);
router.use("/explore-hike", requireAuth({ json: true }), exploreHikeCanonicalRouter);
// Keep the boundary dark in production until explicitly activated; this does
// not publish or migrate any SDE data.
if (canonicalRouteRecordsEnabled()) {
  router.use("/canonical-routes", canonicalRouteRecordsRouter);
}
router.use("/elevation-bank", requireAuth({ json: true }));
router.use(elevationBankRouter);
router.use("/canonical-history", requireAuth({ json: true }));
router.use(canonicalHistoryRouter);
// This router performs an explicit getAuth(req).userId check in every handler;
// requireAuth middleware is a development no-op and is not relied upon here.

// User account management — requires auth.
router.use("/user", requireAuth({ json: true }));
router.use(userRouter);

// Internal verification tools use the established server-validated admin key,
// not a frontend prompt, CORS, or ordinary Clerk user authentication.
// Each verification router enforces the guard before any handler.
router.use(mountainVerificationRouter);
router.use("/admin/hill-verification", hillVerificationAdminRouter);

export default router;
