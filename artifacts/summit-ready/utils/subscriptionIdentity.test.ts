import { describe, expect, it } from "vitest";
import { createSubscriptionIdentity } from "./subscriptionIdentity";

describe("subscription authorization generation", () => {
  it("rejects an old ticket even after switching away and back to the same owner", () => {
    const identity = createSubscriptionIdentity();
    identity.observe("a"); const ticket = identity.capture("a");
    identity.observe("b"); identity.observe("a");
    expect(() => identity.assert(ticket)).toThrow();
    expect(() => identity.assert(identity.capture("a"))).not.toThrow();
  });
  it("blocks signed-out identities, repeated renders and pre-logout tickets", () => {
    const identity = createSubscriptionIdentity();
    identity.observe("a"); const ticket = identity.capture("a");
    let notifications = 0;
    const stop = identity.subscribe(() => { notifications++; });
    identity.invalidate(); identity.observe("a");
    expect(identity.current("a")).toBe(false);
    expect(() => identity.assert(ticket)).toThrow();
    expect(() => identity.capture("a")).toThrow();
    expect(notifications).toBe(1); stop();
    identity.observe(null); identity.observe("a");
    expect(identity.current("a")).toBe(true);
    expect(() => identity.capture(null)).toThrow();
  });
});
