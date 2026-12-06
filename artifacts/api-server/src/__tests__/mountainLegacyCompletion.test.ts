import { describe,it,expect } from "vitest";
import { calculateLegacyStats,reconcileLegacyActivities,type GpsLegacyOuting } from "@workspace/mountain-legacy";
import { verifyLegacyGps,verifiedLegacySummitVisits } from "../services/mountainLegacyVerification";
import { LEGACY_COLLECTIONS,reviewedCollectionCodes } from "../services/mountainLegacyCollections";
import { legacyActivityContext } from "../services/mountainLegacyHistory";
const now=new Date("2026-12-06T12:00:00Z"), start=now.getTime()-1200000;
export function syntheticRecording() {
  const fixes=Array.from({length:61},(_,i)=>({
    lat:57+Math.max(0,i-5)*0.0001,lon:-5,alt:1000,ts:start+i*15000,
    acc:5,altAcc:5,acceptedForTrace:true,source:"foreground",
  }));
  return {rawGPSFixes:fixes,recordingEvents:[{type:"start",ts:start},{type:"finish",ts:fixes.at(-1)!.ts}],
    elevationGain:99999,distance:99999};
}
describe("prospective Legacy GPS software evidence, never sensor attestation",()=>{
  const after=new Date(start-60000);
  it("uses raw fixes, not a manually inflated gain or distance summary",()=>{
    const r=verifyLegacyGps(syntheticRecording(),after,now);
    expect(r.status).toBe("eligible");expect(r.ascentM).toBe(0);
    expect(r.distanceKm).toBeGreaterThan(.3);expect(r.distanceKm).toBeLessThan(1);expect(r.sensorAttested).toBe(false);
  });
  it("does not backfill pre-consent recordings",()=>expect(verifyLegacyGps(syntheticRecording(),new Date(start+1),now).reasons).toContain("before_competition_consent_no_backfill"));
  it.each(["manualEntryId","isDemo","simulated"])("rejects %s even with plausible fixes",field=>{
    expect(verifyLegacyGps({...syntheticRecording(),[field]:true},after,now).status).toBe("ineligible");
  });
  it.each(["virtual","mountain_simulation"])("rejects virtual context %s",kind=>{
    expect(verifyLegacyGps({...syntheticRecording(),activityKind:kind,primaryContext:kind},after,now).status).toBe("ineligible");
  });
  it("requires accuracy, altitude uncertainty and genuine recorder provenance",()=>{
    const s=syntheticRecording();delete(s.rawGPSFixes[3] as any).altAcc;
    expect(verifyLegacyGps(s,after,now).status).toBe("ineligible");
  });
  it("rejects mock flags rather than stripping the evidence",()=>{
    const s=syntheticRecording();Object.assign(s.rawGPSFixes[2],{mocked:true});
    expect(verifyLegacyGps(s,after,now).reasons).toContain("mock_location_evidence");
  });
  it("rejects time reversal",()=>{
    const s=syntheticRecording();s.rawGPSFixes[4].ts=s.rawGPSFixes[3].ts-1;
    expect(verifyLegacyGps(s,after,now).status).toBe("ineligible");
  });
  it("rejects gaps and teleports",()=>{
    const s=syntheticRecording();s.rawGPSFixes[4].lat+=1;
    expect(verifyLegacyGps(s,after,now).status).toBe("ineligible");
  });
  it("does not accept unfinished recordings",()=>{
    expect(verifyLegacyGps({...syntheticRecording(),recordingEvents:[{type:"start",ts:start}]},after,now).status).toBe("ineligible");
  });
  it("rejects a finish hidden in the middle of events",()=>{
    const s=syntheticRecording();s.recordingEvents.splice(1,0,{type:"finish",ts:start+1});
    expect(verifyLegacyGps(s,after,now).status).toBe("ineligible");
  });
  it("requires dwelling close to a real canonical summit with altitude evidence",()=>{
    const peak={id:"canonical-summit",name:"Synthetic peak",elevationM:1000,country:null,region:null,latitude:57,longitude:-5,classificationCodes:[]};
    expect(verifiedLegacySummitVisits(syntheticRecording(),[peak])).toEqual([peak.id]);
    expect(verifiedLegacySummitVisits(syntheticRecording(),[{...peak,elevationM:1100}])).toEqual([]);
    const s=syntheticRecording();s.rawGPSFixes=s.rawGPSFixes.slice(5);
    expect(verifiedLegacySummitVisits(s,[peak])).toEqual([]);
  });
  it("does not infer a summit from a planned route or a claim",()=>{
    expect(verifiedLegacySummitVisits({canonicalMountainId:"fake",trackPoints:[{lat:57,lon:-5}]},[])).toEqual([]);
  });
  it("is retry deterministic",()=>{
    expect(verifyLegacyGps(syntheticRecording(),after,now)).toEqual(verifyLegacyGps(syntheticRecording(),after,now));
  });
  it("detects an identical trace replayed with shifted absolute timestamps",()=>{
    const original=syntheticRecording(),shifted=syntheticRecording();
    for(const fix of shifted.rawGPSFixes) fix.ts+=30000;
    for(const event of shifted.recordingEvents) event.ts+=30000;
    expect(verifyLegacyGps(original,after,now).trackHash).toBe(verifyLegacyGps(shifted,after,now).trackHash);
  });
  it("accepts a documented pause without crediting travel or height changes while paused",()=>{
    const s=syntheticRecording(),pause=s.rawGPSFixes[30].ts,resume=pause+600000;
    for(const point of s.rawGPSFixes.slice(31)){point.ts+=600000;point.lon+=.05;point.alt+=500;}
    s.recordingEvents=[{type:"start",ts:start},{type:"pause",ts:pause},{type:"resume",ts:resume},
      {type:"finish",ts:s.rawGPSFixes.at(-1)!.ts}];
    const r=verifyLegacyGps(s,after,new Date(now.getTime()+600000));
    expect(r.status).toBe("eligible");expect(r.ascentM).toBe(0);expect(r.distanceKm).toBeLessThan(1);
  });
});
describe("owned historical reconciliation and distinct activity contexts",()=>{
  const row=(id:string,extra:Partial<GpsLegacyOuting>={}):GpsLegacyOuting=>({
    id,date:now.toISOString(),peaks:[],ascentM:100,distanceKm:1,validated:false,context:"outdoor",gainSource:"gps",...extra,
  });
  it("joins a transitive identity bridge without dropping independent repeat outings",()=>{
    const rows=[row("a",{aliases:["x"]}),row("b",{aliases:["y"]}),row("bridge",{aliases:["x","y"]}),row("repeat")];
    expect(reconcileLegacyActivities(rows)).toHaveLength(2);
    expect(calculateLegacyStats([],rows).combinedM).toBe(200);
  });
  it("splits GPS actual, manual actual and estimates, excluding indoor/virtual/unclassified",()=>{
    const s=calculateLegacyStats([],[
      row("gps"),row("manual",{gainSource:"manual",ascentM:200}),
      row("estimate",{gainSource:"estimate",ascentM:300}),row("indoor",{context:"indoor",ascentM:400}),
      row("virtual",{context:"virtual",ascentM:500}),row("unknowncontext",{context:"unclassified",ascentM:600}),
      row("unknowngain",{gainSource:"unknown"}),
    ]);
    expect([s.trackedM,s.manualM,s.estimatedM,s.combinedM]).toEqual([100,200,300,600]);
    expect([s.indoorM,s.virtualM,s.unclassifiedM,s.unknownGainOutings]).toEqual([400,500,600,1]);
  });
  it("quarantines inconsistent virtual/outdoor identities instead of crediting a mountain hike",()=>{
    const s=calculateLegacyStats([],[row("a",{sourceId:"same"}),row("b",{sourceId:"same",context:"virtual"})]);
    expect(s.combinedM).toBe(0);expect(s.unclassifiedM).toBe(100);
  });
  it("never guesses a context from a title or training status",()=>{
    expect(legacyActivityContext("training","unknown")).toBe("unclassified");
    expect(legacyActivityContext("training","treadmill")).toBe("indoor");
    expect(legacyActivityContext("mountain_simulation","gps_hike")).toBe("virtual");
  });
  it("does not manufacture consistency from an unknown completion date",()=>{
    expect(calculateLegacyStats([],[row("unknown",{datePrecision:"unknown"})]).activeMonths).toBe(0);
  });
});
describe("reviewed canonical collection membership",()=>{
  it("has exactly fifteen traditional Welsh peaks and three national peaks, all unique",()=>{
    expect(new Set(LEGACY_COLLECTIONS.welsh3000s.map(r=>r[0])).size).toBe(15);
    expect(new Set(LEGACY_COLLECTIONS.threepeaks.map(r=>r[0])).size).toBe(3);
  });
  it("does not promote an ambiguous name, optional top, or invented identity",()=>{
    expect(reviewedCollectionCodes("Y Garn")).toEqual([]);
    expect(reviewedCollectionCodes("fb5854cf-970d-48b1-8e98-e335cbfc1f4b")).toEqual([]);
    expect(reviewedCollectionCodes(LEGACY_COLLECTIONS.welsh3000s[0][0])).toEqual(["welsh3000s","threepeaks"]);
  });
});
