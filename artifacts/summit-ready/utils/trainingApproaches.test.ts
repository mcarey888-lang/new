import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { trainingApproachesForMountain } from "./trainingApproaches";

const mountain = {
  source: "canonical",
  canonicalIdentity: { canonicalSourceKey: "geonames:3181986" },
  trustedFacts: { elevationM: 4808.73 },
};
describe("reviewed training approaches", () => {
  it("offers the agreed Goûter training estimate without requiring a verified map route", () => {
    const [route] = trainingApproachesForMountain(mountain);
    expect(route).toMatchObject({
      name: "Goûter route", elevationGain: 2400, distance: 9,
      highestAltitude: 4808.73, difficulty: "Alpine", distanceBasis: "one_way_approach",
    });
    expect(route?.description).toMatch(/return are excluded/);
    expect(route?.description).toMatch(/not a navigable track/);
    const agreed = readFileSync(new URL("../../api-server/src/data/expeditionReferenceMetrics.ts", import.meta.url), "utf8");
    expect(agreed).toContain(`"mont-blanc": ref("Nid d'Aigle to summit via Goûter; tram access assumed", 2400, 9`);
    for (const url of route!.sources!) expect(agreed).toContain(url);
    expect(route).not.toHaveProperty("geometry");
    expect(route).not.toHaveProperty("identityKey");
  });
  it("does not match names alone, an unverified match, or a missing summit elevation", () => {
    expect(trainingApproachesForMountain({ source: "cache" })).toEqual([]);
    expect(trainingApproachesForMountain({ ...mountain, canonicalIdentity: { canonicalSourceKey: "other" } })).toEqual([]);
    expect(trainingApproachesForMountain({ ...mountain, trustedFacts: {} })).toEqual([]);
  });
  it("keeps the canonical API route boundary unchanged and persists explicit training-only scope", () => {
    const api = readFileSync(new URL("../../api-server/src/routes/mountain.ts", import.meta.url), "utf8");
    expect(api).not.toContain("trainingApproachesForMountain");
    const setup = readFileSync(new URL("../app/setup.tsx", import.meta.url), "utf8");
    expect(setup).toContain("Training reference—not a verified map route");
    expect(setup).toContain('trainingApproach: {');
    expect(setup).toContain('distanceBasis: selectedRoute.distanceBasis');
    expect(setup).toContain("sequence !== lookupSequence.current");
  });
});

describe("questionnaire navigation guard", () => {
  const source = readFileSync(new URL("../app/questionnaire.tsx", import.meta.url), "utf8");
  function harness() {
    let time = 1000;
    const ctx = {
      recovery: { ready: true }, completing: false, canAdvance: vi.fn(() => true),
      lastStepTap: { current: 0 }, stepIndex: 0, TOTAL_STEPS: 9,
      Date: { now: () => time }, setAnimKey: vi.fn(),
      setStepIndex: (update: (index: number) => number) => { ctx.stepIndex = update(ctx.stepIndex); },
      handleComplete: vi.fn(),
    };
    const body = source.match(/function advance\(\) \{([\s\S]*?)\n  \}/)![1]!;
    return { ctx, tick: (value: number) => { time = value; },
      advance: () => new Function("ctx", `with(ctx){${body}}`)(ctx) };
  }
  it("cannot skip unanswered questions or advance twice on a rapid tap", () => {
    const h = harness();
    h.ctx.canAdvance.mockReturnValue(false);
    h.advance();
    expect(h.ctx.stepIndex).toBe(0);
    h.ctx.canAdvance.mockReturnValue(true);
    h.advance();
    h.advance();
    expect(h.ctx.stepIndex).toBe(1);
    h.tick(1500); h.advance();
    expect(h.ctx.stepIndex).toBe(2);
    expect(h.ctx.handleComplete).not.toHaveBeenCalled();
  });
  it("only completes on the final step and waits for recovery/ongoing saves", () => {
    const h = harness();
    h.ctx.recovery.ready = false; h.advance();
    expect(h.ctx.stepIndex).toBe(0);
    h.ctx.recovery.ready = true;
    h.ctx.stepIndex = 8;
    h.ctx.completing = true; h.advance();
    expect(h.ctx.handleComplete).not.toHaveBeenCalled();
    h.ctx.completing = false; h.advance();
    expect(h.ctx.handleComplete).toHaveBeenCalledOnce();
  });
});
