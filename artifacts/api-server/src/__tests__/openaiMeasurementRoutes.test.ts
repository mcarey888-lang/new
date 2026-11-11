import { describe, expect, it, vi } from "vitest";
vi.mock("@clerk/express", () => ({ getAuth: vi.fn(), clerkClient: { users: { getUser: vi.fn() } } }));
import { createMeasurementRouter, measurementEnabled } from "../routes/openai-measurement";
import { emptyMeasurement, type Boundary } from "../services/openaiMeasurement";

function fixture(enabled = true) {
  const state = emptyMeasurement();
  const b: Boundary = {
    enabled: () => enabled, locked: vi.fn(async (_, fn) => fn(state, async () => {}, async () => true)),
    userCreatedAt: vi.fn(async () => Date.now() - 1000), send: vi.fn(async () => {}),
    now: Date.now, appId: "synthetic-app", products: new Set(["synthetic-product"]),
  };
  const auth = vi.fn(() => null as string | null);
  const secret = "synthetic-only-webhook-authorization-long-enough";
  const router = createMeasurementRouter(b, auth, () => secret);
  async function request(path: string, body: unknown, authorization?: string) {
    const handler = (router as any).stack.find((l: any) => l.route?.path === path).route.stack[0].handle;
    const res: any = { statusCode: 200 };
    res.status = (n: number) => { res.statusCode = n; return res; };
    res.json = (value: unknown) => { res.body = value; return res; };
    res.sendStatus = (n: number) => { res.statusCode = n; return res; };
    await handler({ body, get: () => authorization }, res);
    return res;
  }
  return { b, auth, secret, request };
}
describe("actual exported optional measurement route handlers", () => {
  it("release lock remains off even if environment flags are supplied", () => {
    vi.stubEnv("OPENAI_MEASUREMENT_ENABLED", "true");
    expect(measurementEnabled()).toBe(false); vi.unstubAllEnvs();
  });
  it("disabled routes do not look up identity, access data or call providers", async () => {
    const f = fixture(false);
    expect((await f.request("/openai-measurement", {})).statusCode).toBe(404);
    expect((await f.request("/openai-measurement/revenuecat", {})).statusCode).toBe(404);
    expect(f.auth).not.toHaveBeenCalled(); expect(f.b.locked).not.toHaveBeenCalled();
  });
  it("guests cannot grant consent or submit conversions", async () => {
    const f = fixture();
    expect((await f.request("/openai-measurement", {})).statusCode).toBe(401);
    expect(f.b.locked).not.toHaveBeenCalled(); expect(f.b.send).not.toHaveBeenCalled();
  });
  it("invalid/extra client fields cannot turn a registration or purchase flag into evidence", async () => {
    const f = fixture(); f.auth.mockReturnValue("user_synthetic");
    expect((await f.request("/openai-measurement", { action: "purchase", owner: "user_other" })).statusCode).toBe(400);
    expect(f.b.locked).not.toHaveBeenCalled();
  });
  it("a valid authenticated consent request uses only token ownership", async () => {
    const f = fixture(); f.auth.mockReturnValue("user_synthetic");
    const response = await f.request("/openai-measurement", {
      action: "grant", generation: "12345678-1234-4234-8234-123456789012",
      choiceAt: Date.now(), consentVersion: "openai-android-v1",
    });
    expect(response.statusCode).toBe(202); expect(response.body.status).toBe("unattributed");
    expect(f.b.locked).toHaveBeenCalledWith("user_synthetic", expect.any(Function));
  });
  it.each([undefined, "wrong", "Bearer synthetic-client-token"])("webhook auth %s cannot access data", async authorization => {
    const f = fixture();
    expect((await f.request("/openai-measurement/revenuecat", {}, authorization)).statusCode).toBe(401);
    expect(f.b.locked).not.toHaveBeenCalled(); expect(f.b.send).not.toHaveBeenCalled();
  });
  it("authenticated malformed webhook is rejected without storage", async () => {
    const f = fixture();
    expect((await f.request("/openai-measurement/revenuecat", { event: {} }, f.secret)).statusCode).toBe(400);
    expect(f.b.locked).not.toHaveBeenCalled();
  });
  it("storage/Clerk failures return a safe optional error, never raw private details", async () => {
    const f = fixture(); f.auth.mockReturnValue("user_synthetic");
    f.b.locked = vi.fn(async () => { throw new Error("synthetic private connection/token details"); });
    const response = await f.request("/openai-measurement", { action: "withdraw",
      generation: "12345678-1234-4234-8234-123456789012", choiceAt: Date.now() });
    expect(response.statusCode).toBe(503);
    expect(JSON.stringify(response.body)).not.toContain("private");
  });
});
