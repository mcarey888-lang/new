import { createHash } from "node:crypto";
import { z } from "zod/v4";
import type { LegacyPeak } from "@workspace/mountain-legacy";
export const LEGACY_GPS_RULE = "legacy-gps-v1";
const fixSchema = z.object({
  lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180),
  ts: z.number().finite(), alt: z.number().min(-500).max(9000), acc: z.number().min(0).max(25),
  altAcc: z.number().min(0).max(30), acceptedForTrace: z.literal(true),
  source: z.enum(["foreground","background"]),
});
export type LegacyFix = z.infer<typeof fixSchema>;
export interface LegacyVerification {
  status: "eligible" | "ineligible"; reasons: string[]; rule: string;
  startedAt: string | null; endedAt: string | null; distanceKm: number; ascentM: number; durationSeconds: number;
  trackHash: string; summitIds: string[]; sensorAttested: false;
}
export function gpsDistance(a: {lat:number;lon:number}, b: {lat:number;lon:number}) {
  const rad = Math.PI/180, dlat = (b.lat-a.lat)*rad, dlon=(b.lon-a.lon)*rad;
  const h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlon/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(Math.min(1,h)), Math.sqrt(Math.max(0,1-h)));
}
/** Conservative software checks, NOT hardware attestation or fraud-proof GPS.
 * No reported summary/plan/manual gain or claimed peak is authoritative. */
export function verifyLegacyGps(snapshot: Record<string,unknown>, eligibleAfter: Date, now = new Date()): LegacyVerification {
  const result: LegacyVerification = { status:"ineligible",reasons:[],rule:LEGACY_GPS_RULE,startedAt:null,endedAt:null,
    distanceKm:0,ascentM:0,durationSeconds:0,trackHash:"",summitIds:[],sensorAttested:false };
  const blocked = (reason: string) => ({ ...result, reasons:[reason] });
  if (snapshot.manualEntryId || snapshot.primaryContext==="mountain_simulation" ||
    /^(virtual|indoor|treadmill|stepper|stair|gym)/.test(String(snapshot.activityKind??"")) ||
    snapshot.simulated===true || snapshot.isDemo===true)
    return blocked("not_real_recorded_activity");
  const raw = snapshot.rawGPSFixes;
  if (!Array.isArray(raw) || raw.length < 30 || raw.length > 100000) return blocked("raw_quality_evidence_required");
  if(raw.some(f=>f && typeof f==="object" && ((f as any).mocked===true || (f as any).isMocked===true)))
    return blocked("mock_location_evidence");
  const fixes = raw.filter(f => f && typeof f==="object" && (f as any).acceptedForTrace===true);
  if (fixes.length <30 || fixes.length/raw.length <0.8) return blocked("insufficient_accepted_fixes");
  const parsed = z.array(fixSchema).safeParse(fixes);
  if (!parsed.success) return blocked("accuracy_altitude_or_sensor_provenance_missing");
  const pts=parsed.data, first=pts[0], last=pts[pts.length-1];
  const elapsed=(last.ts-first.ts)/1000;
  if(first.ts < eligibleAfter.getTime()) return blocked("before_competition_consent_no_backfill");
  if(last.ts > now.getTime()+30000 || first.ts > now.getTime() || elapsed <300 || elapsed>86400)
    return blocked("invalid_recording_interval");
  const events=z.array(z.object({type:z.enum(["start","pause","resume","finish"]),ts:z.number().finite()})).safeParse(snapshot.recordingEvents);
  if(!events.success || events.data.length<2 || events.data[0].type!=="start" ||
    events.data.at(-1)!.type!=="finish" || Math.abs(events.data[0].ts-first.ts)>60000 ||
    Math.abs(events.data.at(-1)!.ts-last.ts)>60000 || events.data[0].ts<eligibleAfter.getTime())
    return blocked("complete_recording_lifecycle_required");
  let paused=false, previousEvent=events.data[0].ts, pausedAt:number|null=null;
  const pauses:Array<{start:number;end:number}>=[];
  for(const [index,event] of events.data.slice(1).entries()) {
    if(event.ts<previousEvent || event.ts>now.getTime()+30000 ||
      (event.type==="pause" && paused) || (event.type==="resume" && !paused) || event.type==="start" ||
      (event.type==="finish" && index!==events.data.length-2))
      return blocked("invalid_recording_lifecycle");
    if(event.type==="pause") {paused=true;pausedAt=event.ts;}
    if(event.type==="resume" || event.type==="finish") {
      if(pausedAt!==null) pauses.push({start:pausedAt,end:event.ts});
      pausedAt=null;paused=false;
    }
    previousEvent=event.ts;
  }
  const activeSeconds=elapsed-pauses.reduce((sum,p)=>sum+(p.end-p.start)/1000,0);
  if(activeSeconds<300) return blocked("insufficient_active_recording");
  let distance=0, gain=0, stableAltitude=first.alt;
  for(let i=1;i<pts.length;i++) {
    const dt=(pts[i].ts-pts[i-1].ts)/1000, metres=gpsDistance(pts[i-1],pts[i]);
    const overlapping=pauses.filter(p=>p.end>pts[i-1].ts && p.start<pts[i].ts);
    if(overlapping.length) {
      const activeGap=dt-overlapping.reduce((sum,p)=>sum+Math.max(0,Math.min(p.end,pts[i].ts)-Math.max(p.start,pts[i-1].ts))/1000,0);
      if(dt<=0 || activeGap>120) return blocked("gap_jump_speed_or_altitude_anomaly");
      // Never interpolate travel/ascent across a documented pause. Reset the
      // altitude filter, so a lift/drive while paused earns no elevation.
      stableAltitude=pts[i].alt; continue;
    }
    if(dt<=0 || dt>120 || metres/dt>4)
      return blocked("gap_jump_speed_or_altitude_anomaly");
    distance+=metres;
    const window=pts.slice(Math.max(0,i-2),Math.min(pts.length,i+3)).map(p=>p.alt).sort((a,b)=>a-b);
    const altitude=window[Math.floor(window.length/2)];
    if(altitude-stableAltitude>=3) { gain+=altitude-stableAltitude; stableAltitude=altitude; }
    else if(stableAltitude-altitude>=3) stableAltitude=altitude;
  }
  if(distance<300 || distance>200000 || gain>15000 || gain/(activeSeconds/3600)>2000)
    return blocked("distance_or_gain_anomaly");
  // Relative timing detects the same trace replayed with shifted dates, without
  // merging genuine repeat visits whose measured fixes differ.
  const hash=createHash("sha256").update(JSON.stringify(pts.map(p=>[p.lat,p.lon,p.ts-first.ts,p.alt]))).digest("hex");
  return { ...result,status:"eligible",startedAt:new Date(first.ts).toISOString(),endedAt:new Date(last.ts).toISOString(),
    durationSeconds:Math.round(activeSeconds),distanceKm:Math.round(distance)/1000,ascentM:Math.floor(gain),trackHash:hash };
}
export function verifiedLegacySummitVisits(snapshot: Record<string,unknown>, candidates: readonly LegacyPeak[]): string[] {
  const fixes=Array.isArray(snapshot.rawGPSFixes) ? snapshot.rawGPSFixes : [];
  return candidates.filter(peak=>{
    if(peak.latitude===null || peak.longitude===null || peak.elevationM===null) return false;
    let start: number|null=null, previous:number|null=null, count=0;
    for(const raw of fixes) {
      const parsed=fixSchema.safeParse(raw);
      if(!parsed.success) {start=null;previous=null;count=0;continue;}
      const fix=parsed.data;
      if(fix.acc>15 || fix.altAcc>20 || Math.abs(fix.alt-peak.elevationM)>40 ||
        gpsDistance(fix,{lat:peak.latitude,lon:peak.longitude})+fix.acc>40 ||
        (previous!==null && fix.ts-previous>60000)) {start=null;previous=null;count=0;continue;}
      start??=fix.ts; previous=fix.ts;count++;
      if(count>=3 && fix.ts-start>=60000) return true;
    }
    return false;
  }).map(p=>p.id);
}
