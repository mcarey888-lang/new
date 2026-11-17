import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";

/** Execute the actual checked-in checkout callback, not a rewritten algorithm.
 * Store/auth/UI/analytics are synthetic boundaries. No purchase or network. */
const source = ts.createSourceFile("paywall.tsx",
  readFileSync(new URL("../app/paywall.tsx", import.meta.url), "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback = "";
function visit(node: ts.Node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === "confirmPurchase") callback = node.getText(source);
  ts.forEachChild(node, visit);
}
visit(source);
if (!callback) throw new Error("Real confirmPurchase callback not found");
const js = ts.transpileModule(callback, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
function fixture() {
  const owner = { owner: "user_A", generation: 0 };
  const d = {
    setConfirmVisible: vi.fn(), userId: "user_A", activePkg: { synthetic: true },
    purchaseInFlight: { current: false }, usageOwner: { current: owner }, permission: 1 as number | null,
    captureUsagePermission: () => d.permission,
    usagePermissionCurrent: (ticket: number) => d.permission === ticket,
    logAnalyticsEvent: vi.fn(), tier: "pro", activePlan: "monthly",
    purchase: vi.fn(async (_pkg: unknown): Promise<unknown> => ({})),
    verifies: vi.fn(() => true), setError: vi.fn(), setSuccess: vi.fn(),
    TIER_NAME: { pro: "Pro" }, setTimeout: vi.fn(), goOnward: vi.fn(),
  };
  const run = new Function("d", `const {${Object.keys(d).join(",")}}=d;\n${js}\nreturn confirmPurchase;`)(d) as () => Promise<void>;
  return { d, run };
}
describe("actual paywall checkout callback with disposable synthetic store", () => {
  it("synchronous double tap starts exactly one purchase and one confirmation outcome", async () => {
    const { d, run } = fixture();
    let release!: () => void;
    d.purchase.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({}); }));
    const first = run(); const second = run();
    expect(d.purchase).toHaveBeenCalledTimes(1);
    release(); await Promise.all([first, second]);
    expect(d.logAnalyticsEvent.mock.calls.map(c => c[0])).toEqual(["paywall_purchase_started", "paywall_access_confirmed"]);
    expect(d.purchaseInFlight.current).toBe(false);
  });
  it.each([true, false])("separates cancellation from failure, cancelled=%s; retry remains usable", async cancelled => {
    const { d, run } = fixture();
    d.purchase.mockRejectedValueOnce({ userCancelled: cancelled, nested: { private: "discard" } });
    await run();
    expect(d.logAnalyticsEvent.mock.calls.map(c => c[0])).toEqual(["paywall_purchase_started",
      cancelled ? "paywall_purchase_cancelled" : "paywall_purchase_failed"]);
    expect(d.setError).toHaveBeenCalledTimes(cancelled ? 0 : 1);
    await run();
    expect(d.purchase).toHaveBeenCalledTimes(2);
  });
  it("unconfirmed access is not logged as payment or successful access", async () => {
    const { d, run } = fixture(); d.verifies.mockReturnValue(false);
    await run();
    expect(d.logAnalyticsEvent.mock.calls.map(c => c[0])).toEqual(["paywall_purchase_started", "paywall_purchase_unverified"]);
    expect(d.setSuccess).not.toHaveBeenCalled();
  });
  it.each(["withdrawal", "account switch", "switch away and back"])("drops stale outcomes after %s without blocking store completion", async change => {
    const { d, run } = fixture();
    let release!: () => void;
    d.purchase.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({}); }));
    const pending = run();
    if (change === "withdrawal") d.permission = null;
    else d.usageOwner.current = { owner: change === "account switch" ? "user_B" : "user_A", generation: 2 };
    release(); await pending;
    expect(d.logAnalyticsEvent.mock.calls.map(c => c[0])).toEqual(["paywall_purchase_started"]);
    expect(d.setSuccess).toHaveBeenCalledTimes(1);
  });
});
