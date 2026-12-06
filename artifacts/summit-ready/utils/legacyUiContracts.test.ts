import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8");
describe("Legacy presentation integration contracts (not physical layout acceptance)", () => {
  it("keeps a safe-area header outside scrolling content and resets offsets on mode changes", () => {
    const screen = read("app/mountain-legacy.tsx");
    expect(screen).toContain('Math.max(67, insets.top + 8)');
    expect(screen).toContain('<View style={[s.headerBar, { paddingTop: topPad }]}>');
    expect(screen).toMatch(/<Header title=\{title\}[\s\S]*?<\/View>\s*<ScrollView key=\{mode.kind\}/);
    expect(screen).toContain('contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false}');
    expect(screen).toContain('paddingBottom: botPad');
    expect(screen).not.toMatch(/headerBar: \{[^}]*position: "absolute"/);
  });
  it("retains artwork/fallback and bright overlay labels without a daylight override", () => {
    const parts = read("components/legacy/LegacyParts.tsx");
    expect(parts).toContain("LEGACY_PROFILE");
    expect(parts).not.toContain("LEGACY_DAYLIGHT");
    expect(parts).toContain("hasApprovedMountainImage(name)");
    expect(parts).toContain("onError={() => setFailed(true)}");
    expect(parts).toContain("colors={t.photoScrim}");
    const screen = read("app/mountain-legacy.tsx");
    expect(screen).toContain("color: t.onPhoto");
    expect(screen).toContain("textShadowRadius");
  });
  it("retains privacy and all main view modes while making long help expandable", () => {
    const screen = read("app/mountain-legacy.tsx");
    for (const mode of ["gallery", "map", "table", "timeline"]) expect(screen).toContain(`"${mode}"`);
    expect(screen).toContain("<LegacyLeaderboard ownerId={userId}");
    expect(screen).toContain('<Disclosure label="How gain is counted"');
    const sync = read("components/legacy/LegacySync.tsx");
    expect(sync).toContain("Private to your account");
    expect(sync).toContain("<Disclosure");
    expect(sync).toContain("onDiscardPending");
  });
  it("keeps fictional data behind a separate disclosure, outside real identity metrics", () => {
    const profile = read("app/(tabs)/account.tsx");
    expect(profile).toContain('demoAvatar={false}');
    expect(profile).toContain('label="Private fictional sample year"');
    expect(profile).toContain("CompletedHikesSection");
    expect(profile).toContain('testID="feed-mountain-legacy"');
    expect(read("components/SharedTrackScreen.tsx")).toContain("Your saved routes");
    const real = read("components/legacy/LegacyProfileCard.tsx");
    expect(real).not.toContain("sampleYear");
    expect(real).toContain("stats?.combinedM ?? null");
    expect(real).toContain("stats?.outingCount ?? null");
  });
});
