/**
 * Simplified Onboarding — guarded contracts.
 *
 * The core onboarding screen list is strictly 2 screens (Welcome + Goal selection)
 * before Account Creation and optional Quick Add (max 4 core screens total).
 * Uses existing approved mountain artwork and SummitReady logo, with no numbers
 * or invented figures in onboarding copy.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BANK_NOTE, COACH_BOUNDARY, ONBOARDING_INTENTS, ONBOARDING_PATHS,
  ONBOARDING_STEPS, destinationFor, routeForIntent, shellForIntent, stepPosition,
} from "./onboardingSteps";

const ROOT = join(__dirname, "..");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const code = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

describe("simplified onboarding flow (max 4 core screens total)", () => {
  it("uses dark navy #09131E scrim over approved existing mountain artwork", () => {
    const body = code(read("app/onboarding.tsx"));
    expect(body).toContain('testID="onboarding-screen"');
    expect(body).toContain('testID="onboarding-backdrop"');
    expect(body).toContain('require("@/assets/images/hero-base-camp.png")');
    expect(body).toContain('require("@/assets/images/track-mountain-hiker.png")');
    expect(body).toContain('require("@/assets/images/logo.gif")');
    expect(body).toContain("#09131E");
    expect(body).toContain('backdrop: { ...StyleSheet.absoluteFillObject, overflow: "hidden" }');
  });

  it("has exactly two pre-auth core screens in order: welcome and intent", () => {
    expect(ONBOARDING_STEPS).toHaveLength(2);
    expect(ONBOARDING_STEPS.map(s => s.id)).toEqual(["welcome", "intent"]);
  });

  it("carries the approved headlines", () => {
    expect(ONBOARDING_STEPS.map(s => s.headline)).toEqual([
      "Your next adventure starts here.",
      "What's your next adventure?",
    ]);
  });

  it("reports its own position from the list", () => {
    expect(stepPosition("welcome")).toEqual({ index: 0, total: 2 });
    expect(stepPosition("intent")).toEqual({ index: 1, total: 2 });
  });

  it("renders the three compact selectable goal cards", () => {
    expect(ONBOARDING_INTENTS.map(i => i.title)).toEqual([
      "Train for a mountain",
      "Virtual expeditions",
      "Explore & record",
    ]);
    expect(ONBOARDING_INTENTS.map(i => i.planLabel)).toEqual([
      "Pro · Paid",
      "Expeditions or Pro · Paid",
      "Free",
    ]);
  });
});

describe("no figures in a flow that runs before anything is recorded", () => {
  it("the step copy contains no numbers", () => {
    const copy = [
      ...ONBOARDING_STEPS.map(s => `${s.headline} ${s.lede ?? ""} ${s.cta ?? ""}`),
      ...ONBOARDING_PATHS.map(p => `${p.title} ${p.body}`),
      ...ONBOARDING_INTENTS.map(i => `${i.title} ${i.why} ${i.destination}`),
      BANK_NOTE, COACH_BOUNDARY,
    ].join(" ");
    expect(copy).not.toMatch(/\d/);
  });

  it("the screen renders no demonstration totals or fake mountain figures", () => {
    const body = code(read("app/onboarding.tsx"));
    expect(body).not.toMatch(/lifetimeAscent|BANK_DEMO|monthly|yearOnYear/);
    expect(body).not.toMatch(/Mont Blanc|Kilimanjaro|Everest|Helvellyn/);
  });
});

describe("intent decides where you land, and nothing else", () => {
  it("maps to a real shell and a real route", () => {
    expect(shellForIntent("expedition")).toBe("expedition");
    expect(shellForIntent("training")).toBe("training");
    expect(shellForIntent("explore")).toBe("training");
    expect(shellForIntent(null)).toBe("training");

    expect(routeForIntent("expedition")).toBe("/(expedition)/mountains");
    expect(routeForIntent("explore")).toBe("/(tabs)/explore");
    expect(routeForIntent("training")).toBe("/(tabs)/dashboard");
    expect(routeForIntent(null)).toBe("/(tabs)/dashboard");

    expect(destinationFor("expedition")?.destination).toBe("Expeditions");
    expect(destinationFor("training")?.destination).toBe("Training Basecamp");
    expect(destinationFor("explore")?.destination).toBe("Explore");
    expect(destinationFor(null)).toBeNull();
  });

  it("welcome entry screen routes cleanly to goal selection and existing sign-in", () => {
    const body = code(read("app/index.tsx"));
    expect(body).toContain("Your next adventure starts here.");
    expect(body).toContain("Get started");
    expect(body).toContain('start: "intent"');
    expect(body).toMatch(/\(auth\)\/sign-in/);
    expect(body).toContain("Free to get started");
  });
});
