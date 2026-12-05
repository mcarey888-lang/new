import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createMeasurementAdminRouter } from "../routes/openai-measurement-admin";
import { measurementConfiguration } from "../services/openaiMeasurementOperations";

const names = ["APPSFLYER_DEV_KEY", "APPSFLYER_S2S_KEY", "APPSFLYER_RC_WEBHOOK_AUTH"] as const;
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("AppsFlyer runtime presence, never credential disclosure", () => {
  it.each([0, 1, 31, 32, 33])("reports only booleans at receipt length %i", length => {
    const receipt = "x".repeat(length);
    const result = measurementConfiguration({
      APPSFLYER_DEV_KEY: "synthetic-dev-private",
      APPSFLYER_S2S_KEY: "synthetic-s2s-private",
      APPSFLYER_RC_WEBHOOK_AUTH: receipt,
      UNRELATED_PRIVATE_KEY: "unrelated-private",
    }).appsFlyerCredentials;
    expect(result).toEqual({ APPSFLYER_DEV_KEY: true, APPSFLYER_S2S_KEY: true,
      APPSFLYER_RC_WEBHOOK_AUTH: length > 0, receiptAuthorizationMinimumLengthMet: length >= 32 });
    expect(Object.values(result).every(value => typeof value === "boolean")).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/synthetic-dev-private|synthetic-s2s-private|unrelated-private/);
  });
  it("does not infer one credential from another or expose extra environment keys", () => {
    for (const name of names) {
      const result = measurementConfiguration({ [name]: "synthetic-only-one" }).appsFlyerCredentials;
      for (const other of names) expect(result[other]).toBe(other === name);
      expect(Object.keys(result)).toHaveLength(4);
    }
    expect(Object.values(measurementConfiguration({}).appsFlyerCredentials)).toEqual([false, false, false, false]);
  });
});

describe("existing authenticated diagnostic, local HTTP only", () => {
  async function request(header?: string, encoded = false, unavailable = false) {
    const ready = vi.fn(async () => {
      if (unavailable) throw new Error("synthetic-private-database-error");
      return true;
    });
    const validate = vi.fn(async () => "validated_only" as const);
    const app = express();
    app.use("/ops", createMeasurementAdminRouter({ ready, validate }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.on("listening", resolve));
    try {
      const port = (server.address() as { port: number }).port;
      const response = await fetch(`http://127.0.0.1:${port}/ops/diagnostic`, {
        headers: header ? { [encoded ? "x-vx-admin-key-b64" : "x-vx-admin-key"]: header } : {},
      });
      return { response, text: await response.text(), ready, validate };
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  }
  function syntheticEnvironment() {
    vi.stubEnv("ADMIN_API_KEY", "synthetic-admin-only");
    vi.stubEnv("VIRTUAL_ENGINE_ADMIN_KEY", "");
    for (const name of names) vi.stubEnv(name, `synthetic-private-${name}-do-not-disclose`);
  }
  it.each([undefined, "ordinary-user", "malformed%%%"])("rejects unauthorized input %s before database access", async header => {
    syntheticEnvironment();
    const result = await request(header, header === "malformed%%%");
    expect(result.response.status).toBe(401);
    expect(result.ready).not.toHaveBeenCalled();
    expect(result.validate).not.toHaveBeenCalled();
    expect(result.text).not.toContain("appsFlyerCredentials");
    for (const name of names) expect(result.text).not.toContain(`synthetic-private-${name}`);
  });
  it("fails closed without configured admin authentication", async () => {
    syntheticEnvironment();
    vi.stubEnv("ADMIN_API_KEY", "");
    const result = await request("synthetic-admin-only");
    expect(result.response.status).toBe(503);
    expect(result.ready).not.toHaveBeenCalled();
    expect(result.text).not.toContain("appsFlyerCredentials");
  });
  it.each([false, true])("returns exact boolean allowlist behind existing admin authentication, encoded=%s", async encoded => {
    syntheticEnvironment();
    const nativeFetch = fetch;
    const fetchSpy = vi.fn((...args: Parameters<typeof fetch>) => {
      expect(String(args[0])).toMatch(/^http:\/\/127\.0\.0\.1:/);
      return nativeFetch(...args);
    });
    vi.stubGlobal("fetch", fetchSpy);
    const result = await request(encoded ? Buffer.from("synthetic-admin-only").toString("base64") : "synthetic-admin-only", encoded);
    expect(result.response.status).toBe(200);
    expect(result.response.headers.get("cache-control")).toBe("no-store");
    expect(JSON.parse(result.text).configuration.appsFlyerCredentials).toEqual({
      APPSFLYER_DEV_KEY: true, APPSFLYER_S2S_KEY: true, APPSFLYER_RC_WEBHOOK_AUTH: true,
      receiptAuthorizationMinimumLengthMet: true,
    });
    expect(result.validate).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.text).not.toMatch(/synthetic-private|synthetic-admin-only|x-vx-admin-key|Bearer /);
  });
  it("sanitizes a database failure while still returning boolean credential metadata", async () => {
    syntheticEnvironment();
    const result = await request("synthetic-admin-only", false, true);
    expect(result.response.status).toBe(200);
    expect(JSON.parse(result.text).database).toBe("unavailable");
    expect(result.text).not.toContain("synthetic-private-database-error");
    expect(result.validate).not.toHaveBeenCalled();
  });
});
