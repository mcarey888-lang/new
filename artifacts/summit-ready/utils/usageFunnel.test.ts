import { describe, it, expect } from "vitest";
import { ONBOARDING_USAGE_STEPS, safeUsageFields } from "./usageMilestones";
import { parsePrivacyChoice } from "./privacyConsent";
import { REDDIT_APPSFLYER_CONSENT_VERSION, parseRedditAppsFlyerChoice } from "./redditAppsFlyerConsent";
import { APPSFLYER_CONSENT_VERSION } from "./appsFlyerPolicy";
import fs from "node:fs";
import path from "node:path";
const read = (file: string) => fs.readFileSync(path.resolve(import.meta.dirname, "..", file), "utf8");

describe("bounded aggregate usage schema (no provider calls)", () => {
  it.each(["history_invitation_viewed", "history_completed", "history_skipped"] as const)("never transmits mountain/history/customer content in %s", name => {
    expect(safeUsageFields(name, { ...{ names: ["Private summit"], email: "synthetic@example.invalid", count: 99, ascentM: 12345 } })).toEqual({});
  });
  it("measures only the bounded starting purpose, not selected mountain content", () => {
    expect(safeUsageFields("onboarding_starting_point_selected", { surface: "explore", ...{ name: "private" } })).toEqual({ surface: "explore" });
    expect(safeUsageFields("onboarding_starting_point_selected", { surface: "private" as never })).toBeNull();
  });
  it.each(ONBOARDING_USAGE_STEPS)("permits only the literal onboarding step %s", step => {
    expect(safeUsageFields("onboarding_step_viewed", { step, ...{ name: "private", email: "private", coordinates: [1, 2] } })).toEqual({ step });
  });
  it.each(["onboarding_step_viewed", "onboarding_completed", "onboarding_skipped"] as const)("rejects arbitrary content in %s", name => {
    expect(safeUsageFields(name, { step: "private-route-name" })).toBeNull();
  });
  it.each(["explore", "community", "expedition"] as const)("bounds route events to surface %s", surface => {
    expect(safeUsageFields("route_viewed", { surface, ...{ routeId: "private", name: "private" } })).toEqual({ surface });
    expect(safeUsageFields("route_selected", { surface })).toEqual({ surface });
  });
  it("does not accept unknown event names or workout content", () => {
    expect(safeUsageFields("private" as never, {})).toBeNull();
    expect(safeUsageFields("workout_started", { ...{ heartRate: 80, type: "private" } })).toEqual({ surface: "training" });
  });
  it("never upgrades old Reddit or ChatGPT choices to the new Reddit purpose", () => {
    const p = parsePrivacyChoice(JSON.stringify({ version: 1, analytics: true, advertising: true,
      appsFlyer: { version: APPSFLYER_CONSENT_VERSION, owner: "user_A", allowed: true,
        generation: "generation-synthetic-A", choiceAt: 1 } }));
    expect(p?.advertising).toBe(true);
    expect(p?.appsFlyer?.allowed).toBe(true);
    expect(p?.redditAppsFlyer).toBeUndefined();
    expect(parseRedditAppsFlyerChoice(p?.appsFlyer)).toBeUndefined();
  });
  it("accepts only explicit valid new-purpose consent", () => {
    const c = { version: REDDIT_APPSFLYER_CONSENT_VERSION, owner: "user_A", allowed: true,
      generation: "generation-synthetic-A", choiceAt: 1 };
    expect(parseRedditAppsFlyerChoice(c)).toEqual(c);
    for (const change of [{ version: APPSFLYER_CONSENT_VERSION }, { owner: "" }, { choiceAt: -1 }, { generation: "short" }])
      expect(parseRedditAppsFlyerChoice({ ...c, ...change })).toBeUndefined();
  });
});

describe("actual source wiring (static checks, not mounted navigation tests)", () => {
  it("records onboarding step and successful continuation/skip, not identity or intent", () => {
    const source = read("app/onboarding.tsx");
    expect(source).toContain('useUsageVisit("onboarding_step_viewed", { step: step.id })');
    expect(source.indexOf("void completeUsage();")).toBeGreaterThan(source.indexOf("await continueFromOnboarding"));
    expect(source).toContain("if (finishing.current) return;");
  });
  it("records route selection and recording starts at existing controls", () => {
    expect(read("app/mountain.tsx")).toContain('if (selectedKey !== route.key)');
    expect(read("app/community-route.tsx")).toContain('logUsageMilestone("route_viewed",{surface:"community"})');
    expect(read("app/(expedition)/route.tsx")).toContain('logUsageMilestone("route_selected", { surface: "expedition" })');
    expect(read("app/hike-tracking.tsx")).toContain("void logWorkoutStarted();");
  });
  it("does not remove one-shot safety or unlock an advertising path", () => {
    expect(read("lib/appsFlyerPreparation.ts")).toContain("journal?.started || journal?.blocked");
    for (const [file, name] of [["utils/appsFlyerPolicy.ts", "APPSFLYER_RELEASE_VERIFIED"],
      ["utils/redditPolicy.ts", "REDDIT_MEASUREMENT_RELEASE_VERIFIED"],
      ["utils/openaiAttribution.ts", "OPENAI_MEASUREMENT_RELEASE_VERIFIED"]])
      expect(read(file)).toContain(`export const ${name} = false;`);
  });
});
