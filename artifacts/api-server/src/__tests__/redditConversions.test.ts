import { afterEach, describe, expect, it, vi } from "vitest";
import { buildRedditEvent, sendRedditConversion } from "../services/redditConversions";

const base = {
  eventName: "first_open" as const,
  eventAt: 1_788_134_400_000,
  conversionId: "9cc8d542-2ac0-4cc8-9e86-c2028134bf64",
  installId: "df4fae12-0eb0-4f5f-b42c-64422cc9d031",
};

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.REDDIT_CAPI_ACCESS_TOKEN;
  delete process.env.REDDIT_PIXEL_ID;
});

describe("Reddit conversions", () => {
  it("builds an APP custom event with an RFC-4122 installation UUID", () => {
    const event = buildRedditEvent(base);
    expect(event.action_source).toBe("APP");
    expect(event.type).toEqual({ tracking_type: "CUSTOM", custom_event_name: "first_open" });
    expect(event.metadata.conversion_id).toBe(base.conversionId);
    expect(event.user.uuid).toBe(base.installId);
    expect(event.user.uuid).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it("adds revenue metadata to PURCHASE events", () => {
    const event = buildRedditEvent({
      ...base,
      eventName: "purchase",
      plan: "monthly",
      value: 9.99,
      currency: "GBP",
    });
    expect(event.type).toEqual({ tracking_type: "PURCHASE" });
    expect(event.metadata).toMatchObject({ value: 9.99, currency: "GBP", item_count: 1 });
  });

  it("does not post even when a server token and pixel are configured", async () => {
    process.env.REDDIT_CAPI_ACCESS_TOKEN = "server-only-token";
    process.env.REDDIT_PIXEL_ID = "pixel-123";
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(sendRedditConversion({ ...base, testId: "TEST123" })).rejects.toThrow("disabled");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
