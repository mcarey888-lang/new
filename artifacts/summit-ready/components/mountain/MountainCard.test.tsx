import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/constants/tokens", () => import("../../constants/tokens"));
vi.mock("react-native", () => ({
  Pressable: "Pressable", Text: "Text", View: "View",
  Platform: { OS: "ios", select: (v: any) => v.ios ?? v.default },
  StyleSheet: { create: (v: any) => v, absoluteFill: {} },
}));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "LinearGradient" }));
vi.mock("lucide-react-native", () => ({ Check: "Check", Mountain: "MountainIcon", TrendingUp: "TrendingUp" }));
vi.mock("@/components/MountainArtworkImage", () => ({ MountainArtworkImage: "ArtworkImage" }));
import { MountainCard, SummitStatus, summitStatusLabel } from "./MountainCard";

beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });

function render(el: React.ReactElement) {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(el); });
  return r;
}

describe("SummitStatus", () => {
  it("renders nothing for zero, negative or non-finite visits", () => {
    for (const v of [0, -2, NaN, Infinity]) expect(render(<SummitStatus visits={v} />).toJSON()).toBeNull();
  });
  it("labels collected summits", () => {
    const r = render(<SummitStatus visits={3} />);
    expect(r.root.findByProps({ testID: "summit-status" }).props.accessibilityLabel).toBe("Summit collected. Visited 3 times.");
  });
  it("distinguishes summit visits from route completion in route context", () => {
    expect(summitStatusLabel(1, true)).toMatch(/not mean this route was completed/);
  });
});

describe("MountainCard", () => {
  it("shows summit height without inventing route facts and fires onPress", () => {
    const onPress = vi.fn();
    const r = render(<MountainCard name="Helvellyn" subtitle="Lake District" elevationM={950} imageUri="x" visits={2} onPress={onPress} testID="card" />);
    const card = r.root.findByType("Pressable" as any);
    expect(card.props.accessibilityLabel).toContain("950 metre summit");
    expect(card.props.accessibilityLabel).toContain("Summit collected");
    expect(JSON.stringify(r.toJSON())).not.toMatch(/ascent|km/);
    act(() => card.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });
  it("omits status for unvisited cards and shows fallback without image", () => {
    const r = render(<MountainCard name="Skiddaw" onPress={() => {}} />);
    expect(r.root.findAllByProps({ testID: "summit-status" })).toHaveLength(0);
    expect(r.root.findAllByType("MountainIcon" as any)).toHaveLength(1);
  });
});
