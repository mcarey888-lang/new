/**
 * Static, isolated RN-web renders of actual presentation modules.
 * NOT the signed-in app, native pixels, real identities, storage or API evidence.
 * No auth route/provider is mounted; generated HTML cannot run JS or networking.
 */
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ width: 375, scheme: "dark", legacy: null as any, backdrop: "" }));
vi.mock("react-native", async () => {
  const web = await import("react-native-web");
  // Nested native press targets are not nested HTML <button>s. Neutralize
  // static targets so the HTML parser cannot repair/reparent the SSR tree.
  // Real interaction and accessibility behaviour is tested separately.
  const Target = ({ accessibilityRole, role, style, ...props }: any) =>
    <web.View {...props} style={typeof style === "function" ? style({ pressed: false, hovered: false, focused: false }) : style}
      dataSet={{ fixtureRole: accessibilityRole ?? role }} />;
  return { ...web, TouchableOpacity: Target, Pressable: Target,
    useWindowDimensions: () => ({ width: f.width, height: 900, scale: 1, fontScale: 1 }),
    useColorScheme: () => f.scheme };
});
vi.mock("expo-image", () => ({ Image: ({ source, style, contentFit }: any) =>
  <img alt="" src={source?.uri} style={{ position: "absolute", width: "100%", height: "100%",
    objectFit: contentFit ?? "cover", ...(Array.isArray(style) ? Object.assign({}, ...style) : style) }} /> }));
vi.mock("expo-linear-gradient", async () => {
  const { StyleSheet, View } = await import("react-native-web");
  return { LinearGradient: ({ colors, locations, style, children, ...props }: any) =>
    <View {...props} style={[StyleSheet.flatten(style), { backgroundImage: `linear-gradient(to bottom,${colors.map((c: string, i: number) =>
      `${c}${locations ? ` ${locations[i] * 100}%` : ""}`).join(",")})` } as any]}>{children}</View> };
});
vi.mock("react-native-svg", () => {
  const names = ["Svg","Path","G","Circle","Rect","Line","Polyline","Polygon","Ellipse",
    "Defs","LinearGradient","RadialGradient","Stop","ClipPath","Mask","Text","TSpan","Symbol","Use"];
  const exports = Object.fromEntries(names.map(name => [name, ({ children, ...props }: any) =>
    React.createElement(name === "Svg" ? "svg" : name === "G" ? "g" : name === "TSpan" ? "tspan" :
      name[0].toLowerCase() + name.slice(1), props, children)]));
  return { ...exports, default: exports.Svg };
});
vi.mock("lucide-react-native", async () =>
  import("../../mockup-sandbox/node_modules/lucide-react/dist/cjs/lucide-react.js"));
vi.mock("react-native-reanimated", async () => {
  const { View } = await import("react-native-web");
  return { default: { View }, useReducedMotion: () => true, FadeInDown: {} };
});
vi.mock("expo-router", () => ({ router: { push: vi.fn(), back: vi.fn() }, useLocalSearchParams: () => ({}) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 20 }) }));
vi.mock("@clerk/expo", () => ({
  useAuth: () => ({ userId: "ISOLATED-SYNTHETIC-NOT-A-CLERK-ACCOUNT", isSignedIn: true, isLoaded: true }),
  useUser: () => ({ user: null }),
}));
vi.mock("@workspace/api-client-react", () => ({
  getSearchLegacySummitsQueryKey: () => ["isolated-no-api"],
  useSearchLegacySummits: () => ({ data: undefined }),
}));
vi.mock("@/lib/analytics", () => ({ useScreenView: vi.fn(), useUsageVisit: vi.fn(), prepareUsageAction: () => async () => {} }));
vi.mock("@/utils/onboardingContinuation", async () => import("../utils/onboardingContinuation"));
vi.mock("@/hooks/useMountainLegacy", () => ({ useMountainLegacy: () => f.legacy }));
vi.mock("@/hooks/useLegacyExitGuard", () => ({ useLegacyExitGuard: () => ({ requestLeave: (leave: () => void) => leave() }) }));
vi.mock("@/context/AppContext", () => ({ useApp: () => ({ shellMode: "expedition", activeExpedition: null }) }));
vi.mock("@/utils/navigationTargets", async () => import("../utils/navigationTargets"));
vi.mock("@/utils/legacyMountainIntegration", async () => ({
  ...await import("../utils/legacyMountainIntegration"),
  legacyMountainImageUri: () => f.backdrop || undefined,
}));
vi.mock("@/components/MountainArtworkImage", async () => ({
  MountainArtworkImage: (await import("expo-image")).Image,
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "33333333-3333-4333-8333-333333333333" }));
vi.mock("@/utils/mountainImage", () => ({
  hasApprovedMountainImage: () => true, mountainImageUri: () => f.backdrop,
}));
vi.mock("@/components/legacy/AscentForm", () => ({ AscentForm: () => null }));
vi.mock("@/components/legacy/LegacySections", () => ({
  QuickAdd: () => null, LegacyMap: () => null, LegacyLeaderboard: () => null,
}));
vi.mock("@/components/legacy/SummitDetail", () => ({ SummitDetail: () => null, Celebration: () => null }));
vi.mock("@/components/legacy/LegacySync", () => ({
  LegacyPhotoProvider: ({ children }: any) => children,
  PhotoStorage: () => null, ConflictResolver: () => null, RecordingChecks: () => null,
}));
vi.mock("@/components/legacy/legacyPhotoSync", () => ({ purgeLegacyPhotoCache: vi.fn() }));
import { AppRegistry, View } from "react-native";
import { legacyProfile } from "../utils/legacyProfile";
import { LegacyProfileCard } from "../components/legacy/LegacyProfileCard";
import MountainLegacyScreen from "../app/mountain-legacy";
import WelcomeMountainsScreen from "../app/welcome-mountains";
import { MountainLegacyPanel, QuickMountainVisitContent } from "../components/mountain/MountainLegacyPanel";

const output = new URL("../../../generated-artifacts/mountain-legacy/", import.meta.url);
const asset = (path: string, mime: string) => `data:${mime};base64,${readFileSync(new URL(path, import.meta.url)).toString("base64")}`;
const hero = { uri: asset("../assets/images/hero-base-camp.png", "image/png") };
const peak = (id: string, name: string, elevationM: number) => ({
  id, name, elevationM, country: "GB", region: null, latitude: null, longitude: null, classificationCodes: [],
});
const peaks = [peak("synthetic-a", "Synthetic bright-background summit", 1234),
  peak("synthetic-b", "Synthetic second summit", 987)];
const outing = (id: string, extra: any = {}) => ({
  id, revision: 1, peaks, date: { precision: "day", value: "2026-09-12" },
  gain: { source: "manual", metres: 400 }, distanceKm: 6, route: "", notes: "", photos: [],
  createdAt: "2026-09-12T00:00:00Z", updatedAt: "2026-09-12T00:00:00Z",
  deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [], ...extra,
});
const outings = [outing("one"), outing("unknown-date", { date: { precision: "unknown" } })] as any;
const profile = legacyProfile(outings, [], new Date(2026, 8, 20));
const fontCss = ["400Regular", "600SemiBold", "700Bold"].map(name => {
  const weight = name.slice(0, 3), suffix = name.slice(3);
  return `@font-face{font-family:Inter_${name};src:url(${asset(`../node_modules/@expo-google-fonts/inter/${name}/Inter_${name}.ttf`, "font/ttf")})}
  @font-face{font-family:InterFixture;src:url(${asset(`../node_modules/@expo-google-fonts/inter/${name}/Inter_${name}.ttf`, "font/ttf")});font-weight:${weight}}`;
}).join("");
function render(name: string, component: React.ReactElement) {
  AppRegistry.registerComponent("IsolatedLegacy", () => () => component);
  const app = (AppRegistry as any).getApplication("IsolatedLegacy", { initialProps: {} });
  const body = renderToStaticMarkup(app.element);
  const css = renderToStaticMarkup(app.getStyleElement());
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'none'; connect-src 'none'">
  <title>ISOLATED SYNTHETIC RENDER — ${name}</title>${css}<style>${fontCss}
  html,body{margin:0;background:#060F18;color:#fff;width:${f.width}px}
  aside{font:11px/16px InterFixture,sans-serif;background:#10243A;padding:8px;color:#fff}
  </style></head><body><aside>ISOLATED RENDER · SYNTHETIC DATA · NOT SIGNED-IN / NATIVE ACCEPTANCE.
  Static platform/gradient adapters; no native pixels or interactions. No live API/storage/rankings.
  Gallery background is a synthetic contrast target, not summit photography.</aside>${body}</body></html>`;
  expect(html).not.toMatch(/<(script|iframe)\b/);
  expect(html).not.toMatch(/(?:src|href)="https?:/);
  writeFileSync(new URL(`unified-${name}.html`, output), html);
  return html;
}
describe("isolated static presentation exports (not live application tests)", () => {
  it("renders the actual optional post-signup invitation with empty and supplied history, never a rank", () => {
    for (const populated of [false, true]) {
      f.legacy = { ready: true, stats: populated ? profile.stats : legacyProfile([], []).stats };
      const html = render(populated ? "signup-history-populated" : "signup-history-empty", <WelcomeMountainsScreen />);
      expect(html).toContain("Which mountains have you climbed?");
      expect(html).toContain("Skip for now");
      if (populated) expect(html).toContain("not a verified GPS rank");
      else expect(html).not.toContain("unique summits in your collection");
      writeFileSync(new URL(`../../../generated-artifacts/signup-clarity/history-${populated ? "populated" : "empty"}-ISOLATED.html`, import.meta.url), html);
    }
  });
  it("renders the real shared private-history panel and quick-save presentation with synthetic state", () => {
    const p = { ...peaks[0], id: "11111111-1111-4111-8111-111111111111" };
    const owned = [{ ...outings[0], peaks: [p] }];
    f.width = 390;
    f.legacy = { ready: true, stats: legacyProfile(owned, []).stats, outings: owned, gps: [],
      badges: [], syncStatus: "synced", error: null, photoUri: () => null };
    expect(render("mountain-private-history", <View style={{ padding: 16 }}><MountainLegacyPanel peak={p} /></View>))
      .toContain("Summited");
    f.legacy = { ...f.legacy, stats: legacyProfile([], []).stats, outings: [] };
    expect(render("mountain-first-visit", <View style={{ padding: 16 }}><MountainLegacyPanel peak={p} /></View>))
      .toContain("I&#x27;ve climbed this mountain");
    expect(render("mountain-save-content", <View style={{ padding: 16 }}>
      <QuickMountainVisitContent peak={p} saving={false} error={null} onConfirm={() => {}} onDetails={() => {}} />
    </View>)).toContain("date and ascent unknown");
  });
  it("renders actual Profile card populated, empty and unavailable", () => {
    for (const [name, p] of [["profile-populated", profile], ["profile-empty", legacyProfile([], [])],
      ["profile-unavailable", null]] as const) {
      const html = render(name, <View style={{ padding: 16 }}>
        <LegacyProfileCard profile={p} completed={p ? 2 : null} coverage="Synthetic fixture coverage only"
          photoAsset={hero as any} onPress={() => {}} onBankPress={() => {}} />
      </View>);
      expect(html).toContain("View Mountain Legacy");
      expect(html).not.toContain("FICTIONAL ASCENT");
    }
  });
  it("renders the actual Legacy home/gallery at narrow and regular widths", () => {
    f.legacy = { ready: true, stats: profile.stats, outings, gps: [], gpsCoverage: "Synthetic fixture only",
      badges: [], conflicts: [], pendingUploads: [], photoBacklog: [], syncStatus: "synced", error: null };
    f.backdrop = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><rect width="300" height="150" fill="white"/></svg>').toString("base64")}`;
    for (const width of [320, 390]) {
      f.width = width;
      const html = render(`legacy-gallery-${width}`, <MountainLegacyScreen />);
      expect(html).toContain("Synthetic bright-background summit");
      expect(html).toContain("Lifetime ascent");
    }
    f.backdrop = ""; f.width = 390;
    expect(render("legacy-fallback", <MountainLegacyScreen />)).toContain("artwork not available");
    f.legacy = { ...f.legacy, stats: legacyProfile([], []).stats, outings: [] };
    expect(render("legacy-empty", <MountainLegacyScreen />)).toContain("Your mountain history starts here");
  });
});
