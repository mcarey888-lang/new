import { describe, expect, it } from "vitest";
import { retrySummitSearch, summitPickerPlace } from "./summitPickerPresentation";
import { onboardingBackTarget, onboardingProgress } from "./onboardingSteps";
describe("readable summit facts without changing authoritative data", () => {
  it.each(["34B: Lake District C&W", "34C: Lake District E", "Lake District"])("presents %s as a readable parent place", region => {
    const peak = { region, country: "England" };
    expect(summitPickerPlace(peak)).toBe("Lake District, England");
    expect(peak.region).toBe(region);
  });
  it("does not invent or expand unknown regions or duplicate country", () => {
    expect(summitPickerPlace({ region: "12A: Unfamiliar NW", country: "Scotland" })).toBe("Unfamiliar NW, Scotland");
    expect(summitPickerPlace({ region: null, country: null })).toBe("");
    expect(summitPickerPlace({ region: "Scotland", country: "Scotland" })).toBe("Scotland");
  });
});
describe("bounded transient catalogue retry", () => {
  it.each([408, 429, 500, 502, 503, 504])("retries HTTP %i only once", status => {
    expect(retrySummitSearch(0, { status })).toBe(true);
    expect(retrySummitSearch(1, { status })).toBe(false);
  });
  it.each([400, 401, 403, 404, 422])("does not retry HTTP %i", status => {
    expect(retrySummitSearch(0, { status })).toBe(false);
  });
  it("retries a network failure once, but never a cancelled stale search", () => {
    expect(retrySummitSearch(0, new TypeError("network"))).toBe(true);
    expect(retrySummitSearch(1, new TypeError("network"))).toBe(false);
    const abort = new Error("cancelled"); abort.name = "AbortError";
    expect(retrySummitSearch(0, abort)).toBe(false);
  });
});
describe("truthful shortcut and optional guide navigation", () => {
  it.each(["welcome", "intent"] as const)("does not claim mandatory numbered progress on %s", id => {
    expect(onboardingProgress(id).ids).toEqual([]);
    expect(onboardingProgress(id).label).not.toMatch(/Step [0-9]/);
  });
  it("counts only the three optional explanations", () => {
    expect(onboardingProgress("paths").label).toBe("Optional guide 1 of 3");
    expect(onboardingProgress("coach").label).toBe("Optional guide 3 of 3");
  });
  it("returns shortcuts to the entry they came from, without losing optional guide back", () => {
    expect(onboardingBackTarget("intent", true)).toBe("entry");
    expect(onboardingBackTarget("intent", false)).toBe("welcome");
    expect(onboardingBackTarget("paths", true)).toBe("intent");
    expect(onboardingBackTarget("paths", false)).toBe("intent");
    expect(onboardingBackTarget("bank", false)).toBe("previous");
  });
});
