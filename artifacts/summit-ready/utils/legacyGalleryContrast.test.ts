import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web", select: (p: any) => p.default } }));
import { readFileSync } from "node:fs";
import { LEGACY_PROFILE as t } from "../constants/tokens";
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const luminance = (colour: number[]) => colour.map(v => v / 255)
  .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((n, v, i) => n + v * [.2126, .7152, .0722][i], 0);
describe("gallery label-plane contrast independent of image and title wrapping", () => {
  it("keeps both text colours >=4.5:1 even over a completely white image", () => {
    // Old gradient-only labels cross the .45-alpha middle stop when titles
    // wrap. A uniform label surface must not depend on that title's position.
    const overlay = (t as any).photoLabelSurface ?? t.photoScrim[1];
    const [r, g, b, alpha] = overlay.match(/[0-9.]+/g)!.map(Number);
    const backgroundRgb = [r, g, b].map(c => c * alpha + 255 * (1 - alpha));
    const background = luminance(backgroundRgb);
    for (const text of [t.onPhoto, t.onPhotoMuted]) {
      const channels = text.startsWith("#") ? [...rgb(text), 1] : text.match(/[0-9.]+/g)!.map(Number);
      const foreground = channels.slice(0, 3).map((c, i) => c * channels[3] + backgroundRgb[i] * (1 - channels[3]));
      expect((luminance(foreground) + .05) / (background + .05)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("actually applies the guaranteed surface to the wrapping gallery label group", () => {
    const source = readFileSync(new URL("../components/legacy/LegacyDashboard.tsx", import.meta.url), "utf8");
    expect(source).toMatch(/cellText: \{[^}]*backgroundColor: t.photoLabelSurface/);
  });
});
