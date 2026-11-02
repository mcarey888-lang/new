import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { scheduleClerkStartupFallback } from "./clerkStartupFallback";

afterEach(() => vi.useRealTimers());
describe("non-destructive slow Clerk startup", () => {
  it("releases the loading UI after 30s without any credential operations", async () => {
    vi.useFakeTimers();
    const slow = vi.fn(), release = vi.fn();
    const cancel = scheduleClerkStartupFallback(slow, release);
    await vi.advanceTimersByTimeAsync(8000);
    expect(slow).toHaveBeenCalledOnce(); expect(release).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(22000);
    expect(release).toHaveBeenCalledOnce(); cancel();
  });
  it("cancels both callbacks after Clerk loads or the component unmounts", async () => {
    vi.useFakeTimers();
    const slow = vi.fn(), release = vi.fn();
    scheduleClerkStartupFallback(slow, release)();
    await vi.advanceTimersByTimeAsync(60000);
    expect(slow).not.toHaveBeenCalled(); expect(release).not.toHaveBeenCalled();
  });
  it("wires the real startup component without clearing credentials or bypassing sign-in guards", () => {
    const layout = readFileSync(new URL("../app/_layout.tsx", import.meta.url), "utf8");
    const gate = layout.slice(layout.indexOf("function ClerkLoadedOrTimeout("), layout.indexOf("function NativeServicesGate("));
    expect(gate).toContain("return scheduleClerkStartupFallback(");
    expect(gate).not.toMatch(/clearAll|clearToken|deleteItem|signOut/);
    expect(layout).toContain("tokenCache={clerkTokenCache}");
  });
});
