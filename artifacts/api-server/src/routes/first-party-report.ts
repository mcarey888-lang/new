import { Router } from "express";
import { GetFirstPartyReportQueryParams, GetFirstPartyReportResponse } from "@workspace/api-zod";
import { requireAdminKey } from "../middlewares/requireAdminKey";
import { readRevenueCat } from "../services/membershipAccess";
import { createFirstPartyReport, reportWindowSchema } from "../services/firstPartyReport";
import { clerkReportingAccounts, ga4ReportingRead } from "../services/firstPartyConnections";

export function createFirstPartyRouter(read = (input: { startDate: string; endDate: string }) =>
  createFirstPartyReport(input, {
    now: Date.now,
    accounts: clerkReportingAccounts(),
    revenueCat: path => readRevenueCat(path, false),
    project: process.env.REVENUECAT_PROJECT_ID,
    exclusions: process.env.FIRST_PARTY_REPORT_EXCLUSIONS,
    accountEnvironment: "production",
    ga4: ga4ReportingRead(),
  })) {
  const router = Router();
  router.use(requireAdminKey);
  // No request/customer logging or public endpoint; no stateful trial inspection.
  router.get("/", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const query = GetFirstPartyReportQueryParams.safeParse(req.query);
    const parsed = reportWindowSchema.safeParse(query.success ? query.data : null);
    if (!parsed.success || Date.parse(parsed.data.endDate) > Date.now()) {
      res.status(400).json({ error: "Use an inclusive UTC window of at most 31 days, ending no later than today" }); return;
    }
    try { res.json(GetFirstPartyReportResponse.parse(await read(parsed.data))); }
    catch { res.status(503).json({ error: "Private reporting configuration unavailable; no customer details returned" }); }
  });
  return router;
}
export default createFirstPartyRouter();
