import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const read = (file: string) => readFileSync(join(root, file), "utf8");

describe("Track artwork and personal route access", () => {
  it("keeps completed hikes in You and private planned routes in Track", () => {
    const profile = read("components/profile/PrimaryProfilePresentation.tsx");
    const account = read("app/(tabs)/account.tsx");
    const section = read("components/track/SavedRoutesSection.tsx");
    const track = read("components/SharedTrackScreen.tsx");
    const saved = account.slice(account.indexOf('{tab === "saved"'), account.indexOf('{tab === "achievements"'));
    expect(profile).toContain('{ value: "saved", label: "Saved hikes" }');
    expect(saved).toContain("<CompletedHikesSection />");
    expect(saved).not.toContain("SavedRoutesSection");
    expect(track).toContain("Your saved routes");
    expect(track).toContain("listRoutes(getToken)");
    expect(track).toContain('testID="track-route-row"');
    expect(section).toContain('title = "Saved routes"');
    expect(section).toContain('testID = "track-saved-routes"');
    expect(section).toContain("listRoutes(() => tokenGetter.current())");
    expect(section).toContain("result?.owner === userId");
  });

  it("uses the shared map and retains saved-route selection and recording controls", () => {
    const screen = read("components/SharedTrackScreen.tsx");
    expect(screen).toContain("<TrackMap recording={false}");
    expect(screen).not.toContain('require("@/assets/images/track-mountain-hiker.png")');
    for (const id of ["track-resume-activity", "track-route-row", "track-start-hike"]) {
      expect(screen).toContain(`testID="${id}"`);
    }
    expect(screen).toContain("listRoutes(getToken)");
    expect(screen).toContain("Your saved routes");
  });

  it("loads real saved routes on focus and rejects stale account responses", () => {
    const section = read("components/track/SavedRoutesSection.tsx");
    expect(section).toContain("useFocusEffect(useCallback");
    expect(section).toContain("listRoutes(() => tokenGetter.current())");
    expect(section).toContain("result?.owner === userId");
    expect(section).toContain("if (cancelled) return");
    expect(section).toContain("cancelled = true");
    expect(section).toContain("describeRoute(route)");
    expect(section).toContain("plannedRouteId: id");
    expect(section).toContain("No saved routes yet");
    expect(section).toContain("Could not load saved routes");
    expect(section).toContain("Try again");
  });

  it("opens the selected owner-scoped route only after the planner map is ready", () => {
    const planner = read("app/route-planner.tsx");
    expect(planner).toContain('if (msg.type === "ready") setMapReady(true)');
    expect(planner).toContain("if (!mapReady || !plannedRouteId) return");
    expect(planner).toContain('toPage({ type: "clear" })');
    expect(planner).toContain("if (!userId) return");
    expect(planner).toContain("loadRoute(plannedRouteId, () => tokenGetter.current())");
    expect(planner).toContain('toPage({ type: "loadRoute", route: result.value })');
    expect(planner).toContain("if (cancelled) return");
  });
});