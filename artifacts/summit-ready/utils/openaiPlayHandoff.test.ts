import { describe, expect, it } from "vitest";
import { playLinkForOriginalOpenAIReference } from "./openaiPlayHandoff";
import { originalOpenAIReference } from "./openaiAttribution";

describe("two-layer Play referrer handoff — pure encoding, not device evidence", () => {
  it.each(["opaque+plus/equals==", "percent%2B&question?hash#", "Unicode-é-日本", "literal%252F"])(
    "preserves original opaque reference %s byte-for-byte", original => {
      const link = new URL(playLinkForOriginalOpenAIReference(original)!);
      expect(link.origin).toBe("https://play.google.com");
      expect(link.searchParams.get("id")).toBe("uk.summitready.app");
      expect(originalOpenAIReference(link.searchParams.get("referrer")!)).toBe(original);
      expect(link.searchParams.get("oppref")).toBeNull();
    });
  it.each(["", "with space", "line\nbreak", "x".repeat(1025)])("rejects missing/invalid input", input => {
    expect(playLinkForOriginalOpenAIReference(input)).toBeNull();
  });
  it("missing, repeated and marketing-only provenance remains unattributed", () => {
    for (const referrer of ["utm_source=chatgpt", "oppref=a&oppref=b", ""]) {
      expect(originalOpenAIReference(referrer)).toBeNull();
    }
  });
});
