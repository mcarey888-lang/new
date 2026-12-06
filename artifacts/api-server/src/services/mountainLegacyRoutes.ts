import { executeEngineReadOnlyQuery } from "@workspace/db";
import { createCanonicalRouteRecordHandler } from "./mountain/canonicalRouteRecord";
export async function trustedLegacyRouteEstimates(mountainId: string) {
  const clean=mountainId.replace(/^sde:mountain:/i,"");
  if(!/^[0-9a-f-]{36}$/i.test(clean)) return [];
  const candidates=await executeEngineReadOnlyQuery<{identity_key:string;version:string}>(
    "SELECT identity_key,version FROM public.route_identities WHERE mountain_id=$1::uuid AND status='verified' LIMIT 21",[clean]);
  if(candidates.length>20) return [];
  const read=createCanonicalRouteRecordHandler();
  const routes=[];
  for(const candidate of candidates) {
    const result=await read(candidate.identity_key,candidate.version,clean), r=result.record;
    // Exact published geometry/version and start/source evidence are deliberately
    // required. Existing degraded records cannot become trusted estimates.
    if(!r?.geometry || r.geometry.topologyStatus!=="complete" || !r.facts?.ascentM ||
      r.facts.startElevationM===undefined || r.trust?.rightsClassification!=="reusable_geometry" ||
      !r.attribution?.[0]?.sourceUrl) continue;
    routes.push({id:r.route.version.routeId,name:r.route.canonicalName,
      ascentM:Math.round(r.facts.ascentM),evidence:r.attribution[0]?.sourceUrl ?? ""});
  }
  return routes;
}
