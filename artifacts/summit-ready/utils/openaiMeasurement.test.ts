import { beforeEach, describe, expect, it, vi } from "vitest";
import { originalOpenAIReference, OPENAI_MEASUREMENT_RELEASE_VERIFIED } from "./openaiAttribution";
import { parsePrivacyChoice, permits } from "./privacyConsent";
import { reconcileOpenAIMeasurement, runOpenAIMeasurement, type MeasurementContext } from "../lib/openaiMeasurement";

let c: MeasurementContext;
let d: Parameters<typeof reconcileOpenAIMeasurement>[1];
beforeEach(() => {
  c = { owner: "user_A", choice: { version: 1, analytics: false, advertising: false, openai: true,
    openaiOwner: "user_A", openaiGeneration: "12345678-1234-4234-8234-123456789012", openaiChoiceAt: 100 },
    signal: new AbortController().signal, current: () => true, getToken: vi.fn(async () => "synthetic-token") };
  d = { enabled: true, android: true, installed: true, referrer: vi.fn(async () => "oppref=original%2Bclick&rdt_cid=other"),
    installationTime: vi.fn(async () => new Date(50)), post: vi.fn(async () => ({})) };
});
describe("original Play referrer and consent-safe optional client", () => {
  it("retains the original decoded opaque reference, not the other network's ID", () => {
    expect(originalOpenAIReference("oppref=original%2Bclick&rdt_cid=other")).toBe("original+click");
  });
  it.each(["", "rdt_cid=other&utm_source=chatgpt", "oppref=x&oppref=y", "oppref=", "oppref=has+space"])(
    "does not guess reference from %j", value => expect(originalOpenAIReference(value)).toBeNull());
  it("older Reddit grant is not an OpenAI grant", () => {
    const old = parsePrivacyChoice('{"version":1,"analytics":true,"advertising":true}');
    expect(permits(old, "advertising")).toBe(true);
    expect(permits(old, "openai")).toBe(false);
  });
  it("ships hard-disabled; actual wrapper has zero native/token/transport side effects", async () => {
    expect(OPENAI_MEASUREMENT_RELEASE_VERIFIED).toBe(false);
    await runOpenAIMeasurement(c);
    expect(c.getToken).not.toHaveBeenCalled();
  });
  it("transmits only bounded fields using the captured owner's token", async () => {
    await reconcileOpenAIMeasurement(c, d);
    expect(d.post).toHaveBeenCalledWith({
      action: "grant", generation: c.choice!.openaiGeneration, choiceAt: 100,
      oppref: "original+click", installedAt: 50, consentVersion: "openai-android-v1",
    }, "synthetic-token", c.signal);
  });
  it("missing reference means no token request or guessed conversion", async () => {
    d.referrer = vi.fn(async () => "utm_source=chatgpt");
    await reconcileOpenAIMeasurement(c, d);
    expect(c.getToken).not.toHaveBeenCalled(); expect(d.post).not.toHaveBeenCalled();
  });
  it.each(["signed-out", "other-owner", "web", "Expo-Go", "disabled"])("does not measure %s", async variant => {
    if (variant === "signed-out") c.owner = null;
    if (variant === "other-owner") c.owner = "user_B";
    if (variant === "web") d.android = false;
    if (variant === "Expo-Go") d.installed = false;
    if (variant === "disabled") d.enabled = false;
    await reconcileOpenAIMeasurement(c, d);
    expect(d.referrer).not.toHaveBeenCalled(); expect(c.getToken).not.toHaveBeenCalled();
  });
  it("withdrawal requires no referrer read and carries no previous attribution", async () => {
    c.choice!.openai = false;
    await reconcileOpenAIMeasurement(c, d);
    expect(d.referrer).not.toHaveBeenCalled();
    expect(vi.mocked(d.post).mock.calls[0][0]).toEqual({
      action: "withdraw", generation: c.choice!.openaiGeneration, choiceAt: 100,
    });
  });
  it.each(["referrer", "installationTime", "post"])("%s failure cannot reject sign-in or purchase callers", async which => {
    (d[which as "referrer"] as any) = vi.fn(async () => { throw new Error("synthetic private failure"); });
    await expect(reconcileOpenAIMeasurement(c, d)).resolves.toBeUndefined();
  });
  it("delayed native completion after logout/account switch never obtains a token", async () => {
    d.referrer = async () => { c.current = () => false; return "oppref=old"; };
    await reconcileOpenAIMeasurement(c, d);
    expect(c.getToken).not.toHaveBeenCalled(); expect(d.post).not.toHaveBeenCalled();
  });
  it("delayed token after consent withdrawal is not transmitted", async () => {
    c.getToken = async () => { c.current = () => false; return "synthetic-old-token"; };
    await reconcileOpenAIMeasurement(c, d);
    expect(d.post).not.toHaveBeenCalled();
  });
});
