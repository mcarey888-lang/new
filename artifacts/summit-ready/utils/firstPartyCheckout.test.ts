import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, it, expect, vi } from "vitest";

/** Actual checkout handler body, synthetic store and consent/UI boundaries.
 * No store purchase, Firebase or external requests.
 */
const source = readFileSync(new URL("../app/paywall.tsx", import.meta.url), "utf8");
function actualConfirm(context: object) {
  const file = ts.createSourceFile("paywall.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler = "";
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === "confirmPurchase") handler = node.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  const js = ts.transpileModule(handler, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return runInNewContext(`${js}\nconfirmPurchase`, context) as () => Promise<void>;
}
function fixture() {
  return { setConfirmVisible: vi.fn(), userId: "synthetic-owner", activePkg: {},
    purchaseInFlight: { current: false }, usageOwner: { current: "synthetic-owner" },
    captureUsagePermission: () => 1 as number | null, usagePermissionCurrent: vi.fn(() => true),
    logAnalyticsEvent: vi.fn(async (_name: string, _params?: unknown) => {}), tier: "pro", activePlan: "annual",
    purchase: vi.fn(async (_pkg: unknown) => ({})), verifies: vi.fn(() => true),
    setError: vi.fn(), setSuccess: vi.fn(), TIER_NAME: { pro: "Pro" },
    setTimeout: vi.fn(), goOnward: vi.fn() };
}
describe("actual checkout orchestration, never first-payment authority", () => {
  it.each(["success", "unverified", "cancelled", "failed"] as const)(
    "reports only the bounded %s action result", async outcome => {
      const f = fixture();
      if (outcome === "unverified") f.verifies.mockReturnValue(false);
      if (outcome === "cancelled") f.purchase.mockRejectedValue({ userCancelled: true });
      if (outcome === "failed") f.purchase.mockRejectedValue(new Error("synthetic"));
      await actualConfirm(f)();
      expect(f.logAnalyticsEvent.mock.calls.map(([name]) => name)).toEqual(["paywall_purchase_started", {
        success: "paywall_access_confirmed", unverified: "paywall_purchase_unverified",
        cancelled: "paywall_purchase_cancelled", failed: "paywall_purchase_failed",
      }[outcome]]);
      expect(f.purchaseInFlight.current).toBe(false);
      expect(JSON.stringify(f.logAnalyticsEvent.mock.calls)).not.toMatch(/first_paid|subscription_started|transaction|synthetic-owner/);
    });
  it.each(["withdrawal", "account-change"] as const)("drops the later result after %s", async change => {
    const f = fixture();
    f.purchase.mockImplementation(async () => {
      if (change === "withdrawal") f.usagePermissionCurrent.mockReturnValue(false);
      else f.usageOwner.current = "other-owner";
      return {};
    });
    await actualConfirm(f)();
    expect(f.logAnalyticsEvent.mock.calls.map(([name]) => name)).toEqual(["paywall_purchase_started"]);
    expect(f.setSuccess).toHaveBeenCalled(); // Existing access/UI behavior is unchanged.
  });
  it("does not start a second store operation or emit when checkout is already in flight", async () => {
    const f = fixture(); f.purchaseInFlight.current = true;
    await actualConfirm(f)();
    expect(f.purchase).not.toHaveBeenCalled(); expect(f.logAnalyticsEvent).not.toHaveBeenCalled();
  });
  it("keeps legacy mode completion distinct from the six-screen tour", () => {
    const legacy = readFileSync(new URL("../app/mode-select.tsx", import.meta.url), "utf8");
    expect(legacy).not.toContain('"onboarding_completed"');
    expect(legacy.match(/"mode_selection_completed"/g)).toHaveLength(3);
  });
});
