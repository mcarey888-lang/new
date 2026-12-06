import { JWT } from "google-auth-library";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { z } from "zod/v4";
import type { AccountObservation } from "./firstPartyReport";

export const REPORT_PROPERTY = "539385512";
export const REPORT_CLERK_INSTANCE = "ins_3G4ypb1BIuuevfmFaWYAhrX2pZU";
/** Static errors only: never return/log credentials, upstream response bodies or headers. */
export class ReportingAccessError extends Error {
  constructor(public readonly code: "missing" | "unauthorized" | "forbidden" | "wrong_instance" |
    "configuration" | "quota" | "provider") { super(code); }
}
function accessStatus(status: number): never {
  throw new ReportingAccessError(status === 401 ? "unauthorized" :
    status === 403 ? "forbidden" : status === 429 ? "quota" : "provider");
}
type JsonRead = (path: string) => Promise<unknown>;

/** Production instance is proven by GET /instance BEFORE any account read.
 * No mutation, settings API, signup, session or token activation is exposed.
 */
export function productionAccounts(read: JsonRead) {
  let verified: Promise<void> | undefined;
  return async (offset: number): Promise<{ data: AccountObservation[]; totalCount: number }> => {
    verified ??= (async () => {
      const instance = z.object({ id: z.string() }).parse(await read("/instance"));
      if (instance.id !== REPORT_CLERK_INSTANCE) throw new ReportingAccessError("wrong_instance");
    })();
    await verified;
    const page = z.object({ data: z.array(z.object({
      id: z.string(), created_at: z.number(),
      private_metadata: z.record(z.string(), z.unknown()).optional(),
    })), total_count: z.number() }).parse(await read(`/users?limit=100&offset=${offset}&order_by=%2Bcreated_at`));
    return { data: page.data.map(u => ({ id: u.id, createdAt: u.created_at, privateMetadata: u.private_metadata })),
      totalCount: page.total_count };
  };
}

export function clerkReportingAccounts(env: NodeJS.ProcessEnv = process.env,
  http: typeof fetch = fetch, connectors = new ReplitConnectors()) {
  const key = env.FIRST_PARTY_CLERK_SECRET_KEY || env.CLERK_SECRET_KEY || env.CLERK_DEV_SECRET_KEY;
  // Use an explicit reporting credential or the existing LIVE runtime key only.
  // Never change the authentication application's key to enable reporting.
  const direct = env.FIRST_PARTY_CLERK_SECRET_KEY || key?.startsWith("sk_live_");
  let prefix = ""; // Connector base may already include /v1; both paths are GET-only.
  return productionAccounts(async path => {
    if (direct && key) {
      const response = await http(`https://api.clerk.com/v1${path}`, {
        method: "GET", headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) accessStatus(response.status);
      return response.json();
    }
    let response: Response;
    try {
      response = await connectors.proxy("clerk", `${prefix}${path}`, { method: "GET", signal: AbortSignal.timeout(10_000) });
      if (response.status === 404 && path === "/instance" && !prefix) {
        prefix = "/v1";
        response = await connectors.proxy("clerk", `${prefix}${path}`, { method: "GET", signal: AbortSignal.timeout(10_000) });
      }
    } catch { throw new ReportingAccessError("missing"); }
    if (!response.ok) accessStatus(response.status);
    return response.json();
  });
}

const serviceAccount = z.object({ type: z.literal("service_account"),
  client_email: z.email(), private_key: z.string().min(32) });
export type GaRead = (body: Record<string, unknown>) => Promise<unknown>;
/** Read-only Analytics Data API. Its reporting RPC uses POST; it does NOT
 * collect events or change the property. Only the requested property is reachable.
 */
export function ga4ReportingRead(raw = process.env.FIRST_PARTY_GA4_SERVICE_ACCOUNT_JSON): GaRead {
  let client: JWT | undefined;
  return async body => {
    if (!raw) throw new ReportingAccessError("missing");
    if (!client) {
      const parsed = serviceAccount.safeParse((() => { try { return JSON.parse(raw); } catch { return null; } })());
      if (!parsed.success) throw new ReportingAccessError("configuration");
      client = new JWT({ email: parsed.data.client_email, key: parsed.data.private_key,
        scopes: ["https://www.googleapis.com/auth/analytics.readonly"] });
    }
    try {
      return (await client.request({ url: `https://analyticsdata.googleapis.com/v1beta/properties/${REPORT_PROPERTY}:runReport`,
        method: "POST", data: body, timeout: 10_000, retry: false })).data;
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      accessStatus(status ?? 0);
    }
  };
}
