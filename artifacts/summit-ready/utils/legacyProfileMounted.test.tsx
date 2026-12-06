import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ scheme: "dark", width: 375 }));
vi.mock("react-native", () => ({
  Platform: { OS: "web", select: (options: any) => options.default },
  View: "View", Text: "Text", TouchableOpacity: "TouchableOpacity", Pressable: "Pressable",
  TextInput: "TextInput", ActivityIndicator: "ActivityIndicator",
  StyleSheet: { create: (s: unknown) => s, absoluteFill: {} },
  useWindowDimensions: () => ({ width: f.width, height: 812 }),
  useColorScheme: () => f.scheme,
}));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("lucide-react-native", () => ({
  Info: () => null, Mountain: () => null, TrendingUp: () => null, Check: () => null,
  ChevronLeft: () => null, ChevronDown: () => null,
}));
vi.mock("@/components/elevation/BankStatIcons", () => ({
  HikerIcon: () => null, SummitIcon: () => null, ExpeditionFlagIcon: () => null, MovingTimeIcon: () => null,
}));
vi.mock("@/constants/tokens", async () => import("../constants/tokens"));
vi.mock("@/utils/elevationBankHero", async () => import("./elevationBankHero"));
vi.mock("@/utils/mountainImage", () => ({ hasApprovedMountainImage: () => false, mountainImageUri: () => "" }));
vi.mock("@/components/elevation/ElevationBankHero", async () => import("../components/elevation/ElevationBankHero"));
import { LegacyProfileCard } from "../components/legacy/LegacyProfileCard";
import { legacyProfile } from "./legacyProfile";
import { useLegacyTheme } from "../components/legacy/LegacyParts";
import { LEGACY_PROFILE } from "../constants/tokens";

let tree: ReactTestRenderer | null = null;
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; f.scheme = "dark"; f.width = 375; });
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = null; });
const text = () => JSON.stringify(tree!.toJSON());
async function mount(profile: ReturnType<typeof legacyProfile> | null, complete: number | null = 0) {
  const open = vi.fn(), bank = vi.fn();
  await act(async () => { tree = create(<LegacyProfileCard profile={profile} completed={complete} coverage="Only synthetic test history" onPress={open} onBankPress={bank} />); });
  return { open, bank };
}
describe("actual approved Profile hero and Legacy card orchestration", () => {
  it("opens Legacy from the entire card, never the Bank", async () => {
    const { open, bank } = await mount(legacyProfile([], []));
    const card = tree!.root.findAllByType("TouchableOpacity").find(n => n.props.testID === "profile-mountain-legacy")!;
    await act(async () => card.props.onPress());
    expect(open).toHaveBeenCalledTimes(1);
    expect(bank).not.toHaveBeenCalled();
    expect(text()).toContain("View Mountain Legacy");
  });
  it("opens lifetime information rather than the Bank and stops propagation", async () => {
    const { open, bank } = await mount(legacyProfile([], []));
    const stopPropagation = vi.fn();
    const info = tree!.root.findAllByType("TouchableOpacity").find(n => n.props.accessibilityLabel === "About lifetime ascent")!;
    await act(async () => info.props.onPress({ stopPropagation }));
    expect(bank).not.toHaveBeenCalled();
    expect(text()).toContain("Multi-summit outings count gain once");
    expect(open).not.toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalledTimes(1);
  });
  it("shows unavailable rather than a made-up empty balance", async () => {
    await mount(null, null);
    expect(text()).toContain("personal history not loaded");
    expect(text()).not.toContain("FICTIONAL ASCENT");
    expect(text()).not.toContain("metres banked");
  });
  it("shows a genuinely empty history without inventing a highest summit", async () => {
    await mount(legacyProfile([], []));
    expect(text()).toContain("0 metres combined lifetime ascent");
    expect(text()).toContain("Highest real summit");
    expect(text()).not.toContain("Highest summit ·");
  });
  it("renders actual populated stats and source split, not altitude as gain", async () => {
    await mount(legacyProfile([], [{ id: "gps", date: "2026-09-01", ascentM: 123, distanceKm: 2, validated: false,
      peaks: [{ id: "summit", name: "Fixture peak", elevationM: 987, country: null, region: null, latitude: null, longitude: null, classificationCodes: [] }] }], new Date(2026, 8, 20)), 2);
    expect(text()).toContain("123 metres combined lifetime ascent");
    expect(text()).toContain("GPS 123 m · Manual 0 m · Estimated 0 m");
    expect(text()).toContain("987 m");
    expect(text()).toContain("Fixture peak");
    expect(text()).toContain("Personal history · separate from Elevation Bank");
    expect(text()).not.toContain("SAMPLE YEAR");
  });
  it("hides detailed provenance until accessible help is expanded", async () => {
    await mount(legacyProfile([], []));
    expect(text()).not.toContain("Only synthetic test history");
    const button = tree!.root.findAllByType("Pressable").find(n => n.props.testID === "profile-legacy-info-toggle")!;
    expect(button.props.accessibilityState.expanded).toBe(false);
    await act(async () => button.props.onPress());
    expect(text()).toContain("Only synthetic test history");
    expect(text()).toContain("not assigned to a month");
  });
  it("keeps a long highest-summit value legible in narrow web renders that lack native auto-shrink", async () => {
    f.width = 320;
    await mount(legacyProfile([], [{ id: "gps", date: "2026-09-01", ascentM: 123, distanceKm: 2, validated: false,
      peaks: [{ id: "summit", name: "Fixture peak", elevationM: 1234, country: null, region: null,
        latitude: null, longitude: null, classificationCodes: [] }] }]));
    const value = tree!.root.findAllByType("Text").find(n => n.props.children === "1,234 m")!;
    expect(value).toBeDefined();
    expect(value.props.style.some((s: any) => s?.fontSize === 16)).toBe(true);
  });
  it.each(["light", "dark"])("uses the existing dark navy brand in system %s without a sage override", async scheme => {
    f.scheme = scheme;
    let value: ReturnType<typeof useLegacyTheme> | undefined;
    function ThemeProbe() { value = useLegacyTheme(); return null; }
    await act(async () => { tree = create(<ThemeProbe />); });
    expect(value?.bg).toBe("#060F18");
    expect(value?.accent).toBe("#167DF7");
    expect(value?.onPhoto).toBe("#FFFFFF");
  });
  it("keeps small labels, placeholders and primary-button ink above 4.5:1", () => {
    const luminance = (hex: string) => {
      const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
    };
    const contrast = (a: string, b: string) => {
      const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
    const t = LEGACY_PROFILE;
    for (const foreground of [t.text, t.textMuted, t.textDim, t.textFaint, t.accentText]) {
      for (const background of [t.bg, t.panel, t.panelSub]) expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(t.accentInk, t.accent)).toBeGreaterThanOrEqual(4.5);
  });
});
