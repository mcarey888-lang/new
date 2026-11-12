import express from "express";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@clerk/express", () => ({ getAuth: () => ({ userId: null }),
  clerkClient: { users: { getUser: vi.fn() } } }));
import { createAppsFlyerRouter } from "../routes/appsflyer-measurement";
import { transactionFixture, AF_INPUT, AF_OWNER, AF_NOW } from "./fixtures/appsFlyerTransactionFixture";

const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await new Promise<void>(resolve => server.close(() => resolve()));
});
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(r => { resolve = r; });
  return { promise, resolve };
}
async function httpFixture() {
  const f = transactionFixture(), app = express();
  app.use(express.json());
  app.use(createAppsFlyerRouter(f.boundary, () => AF_OWNER));
  const server = app.listen(0, "127.0.0.1"); servers.push(server);
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const request = () => fetch(`http://127.0.0.1:${address.port}/appsflyer-measurement`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(AF_INPUT),
  });
  return { ...f, request };
}

describe("committed reservation before external dispatch — actual store, synthetic pg wire", () => {
  it("control: the historical transaction-local sender duplicates on acceptance then COMMIT rollback", async () => {
    const f = transactionFixture();
    let sends = 0;
    // Minimal historical ordering, using the real store, not a claimed replay
    // of the full previous factory. Establish that this fake models rollback.
    const unsafe = () => f.store.locked(AF_OWNER, async (s, save) => {
      if (s.events.length) return;
      s.events.push({ id: "synthetic", name: "sr_registration", at: AF_NOW, status: "attempted" });
      await save(); sends++;
      if (sends === 1) f.pool.failCommit = "rollback";
    });
    await expect(unsafe()).rejects.toThrow("Synthetic commit");
    expect(f.pool.rows.has(AF_OWNER)).toBe(false);
    await unsafe(); expect(sends).toBe(2);
  });
  it("reservation commit failure sends nothing; retry after definite rollback sends just once", async () => {
    const f = transactionFixture(); f.pool.failCommit = "rollback";
    await expect(f.confirm()).rejects.toThrow("Synthetic commit");
    expect(f.send).not.toHaveBeenCalled(); expect(f.pool.rows.has(AF_OWNER)).toBe(false);
    expect(await f.confirm()).toBe("accepted");
    expect(await f.confirm()).toBe("accepted");
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.pool.trace.indexOf("COMMIT:ok")).toBeLessThan(f.pool.trace.findIndex(t => t.startsWith("SEND:")));
  });
  it("provider acceptance cannot be rolled back: a subsequent commit failure never resends the event", async () => {
    const f = transactionFixture();
    f.send.mockImplementation(async (_uid, event) => {
      expect(f.pool.rows.get(AF_OWNER)?.appsFlyer?.events[0].status).toBe("attempted");
      expect(f.pool.locks.size).toBe(0);
      f.pool.trace.push(`SEND:${event.id}`);
      f.pool.failCommit = "rollback"; // failure AFTER external acceptance
    });
    expect(await f.confirm()).toBe("accepted"); // no commit occurs after send
    await expect(f.confirm()).rejects.toThrow("Synthetic commit");
    expect(await f.confirm()).toBe("accepted");
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("first-paid conversion also remains consumed after acceptance and a later commit failure", async () => {
    const f = transactionFixture(); await f.confirm();
    expect(await f.service.receipt(AF_OWNER, {
      id: "synthetic-receipt", app_id: "appSYNTHETIC", app_user_id: AF_OWNER,
      type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
      product_id: "summit_ready_premium_monthly:monthly-base", transaction_id: "synthetic-payment",
      purchased_at_ms: AF_NOW, event_timestamp_ms: AF_NOW, period_type: "NORMAL",
      price_in_purchased_currency: 4.99, currency: "GBP",
    }, true)).toBe("accepted");
    f.send.mockImplementation(async (_uid, event) => {
      expect(event.name).toBe("sr_first_paid");
      expect(f.pool.rows.get(AF_OWNER)?.appsFlyer?.events.find(e => e.id === event.id)?.status).toBe("attempted");
      expect(f.pool.locks.size).toBe(0);
      f.pool.failCommit = "rollback";
    });
    expect(await f.confirm()).toBe("accepted");
    await expect(f.confirm()).rejects.toThrow("Synthetic commit");
    expect(await f.confirm()).toBe("accepted");
    expect(f.send.mock.calls.map(call => call[1].name)).toEqual(["sr_registration", "sr_first_paid"]);
  });
  it("uncertain reservation commit sends nothing and never retries a persisted attempted marker", async () => {
    const f = transactionFixture(); f.pool.failCommit = "uncertain";
    await expect(f.confirm()).rejects.toThrow("lost commit acknowledgement");
    expect(f.pool.rows.get(AF_OWNER)?.appsFlyer?.events[0].status).toBe("attempted");
    expect(f.send).not.toHaveBeenCalled();
    expect(await f.confirm()).toBe("accepted");
    expect(f.send).not.toHaveBeenCalled(); // intentional possible loss
  });
  it("privacy recheck commit failure also blocks dispatch; reservation stays consumed", async () => {
    const f = transactionFixture();
    f.pool.afterNextCommit = async () => { f.pool.failCommit = "rollback"; };
    await expect(f.confirm()).rejects.toThrow("Synthetic commit");
    expect(f.send).not.toHaveBeenCalled();
    expect(f.pool.rows.get(AF_OWNER)?.appsFlyer?.events[0].status).toBe("attempted");
    expect(await f.confirm()).toBe("accepted"); expect(f.send).not.toHaveBeenCalled();
  });
  it.each(["before-acceptance", "after-acceptance"])("failed/uncertain dispatch %s is not retried", async mode => {
    const f = transactionFixture(); let accepted = 0;
    f.send.mockImplementation(async () => {
      if (mode === "after-acceptance") accepted++;
      throw new Error("Synthetic provider failure with private details");
    });
    expect(await f.confirm()).toBe("unavailable");
    expect(await f.confirm()).toBe("accepted");
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(accepted).toBe(mode === "after-acceptance" ? 1 : 0);
  });
  it("concurrent requests cannot acquire a second reservation or send inside the first transaction", async () => {
    const f = transactionFixture(), entered = deferred(), resume = deferred();
    f.pool.beforeNextCommit = async () => { entered.resolve(); await resume.promise; };
    const first = f.confirm(); await entered.promise;
    await expect(f.confirm()).rejects.toThrow("Measurement unavailable"); // real try-advisory behavior
    expect(f.send).not.toHaveBeenCalled();
    resume.resolve(); expect(await first).toBe("accepted");
    await Promise.all([f.confirm(), f.confirm()].map(p => p.catch(() => "busy")));
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.pool.locks.size).toBe(0);
  });
  it("withdrawal committed between reservation and dispatch suppresses delivery and stale regrant", async () => {
    const f = transactionFixture();
    f.pool.afterNextCommit = async () => { expect(await f.withdraw()).toBe("withdrawn"); };
    expect(await f.confirm()).toBe("denied");
    expect(f.send).not.toHaveBeenCalled();
    expect(await f.confirm()).toBe("denied");
    expect(f.pool.rows.get(AF_OWNER)?.appsFlyer?.uid).toBeUndefined();
  });
  it("deletion ledger wins between reservation and dispatch, with other accounts preserved", async () => {
    const f = transactionFixture();
    f.pool.afterNextCommit = async () => { f.deleteOwner(); };
    await expect(f.confirm()).rejects.toThrow("Measurement unavailable");
    await expect(f.confirm()).rejects.toThrow("Measurement unavailable");
    expect(f.send).not.toHaveBeenCalled(); expect(f.pool.rows.has(AF_OWNER)).toBe(false);
    expect(f.pool.rows.get("user_OTHER")).toEqual(f.other);
  });
  it.each(["abort", "account-switch", "disable"])("%s after commit prevents dispatch without reviving pending events", async mode => {
    const f = transactionFixture();
    f.pool.afterNextCommit = async () => {
      if (mode === "abort") f.abort.abort();
      if (mode === "account-switch") f.switchOwner();
      if (mode === "disable") f.disable();
    };
    expect(await f.confirm()).toBe("denied"); expect(f.send).not.toHaveBeenCalled();
    expect(f.pool.rows.get(AF_OWNER)?.appsFlyer?.events[0].status).toBe("attempted");
  });
});

describe("SDK HTTP authorization cannot escape a failed transaction", () => {
  it("returns no events before COMMIT, and no authorization on a failed reservation", async () => {
    const f = await httpFixture(), entered = deferred(), resume = deferred();
    f.pool.beforeNextCommit = async () => { entered.resolve(); await resume.promise; };
    let responded = false;
    const pending = f.request().then(r => { responded = true; return r; });
    await entered.promise; expect(responded).toBe(false);
    f.pool.failCommit = "rollback"; resume.resolve();
    const failed = await pending;
    expect(failed.status).toBe(503); expect(await failed.text()).not.toMatch(/sr_registration|attempted|Synthetic/);
    expect(f.pool.rows.has(AF_OWNER)).toBe(false);
    const success = await f.request(); expect(success.status).toBe(200);
    const body: any = await success.json(); expect(body.events).toHaveLength(1);
    expect(f.pool.rows.get(AF_OWNER)?.appsFlyer?.events[0].status).toBe("attempted");
    const duplicate: any = await (await f.request()).json(); expect(duplicate.events).toEqual([]);
    expect(f.send).not.toHaveBeenCalled(); // route buffers instead of provider sending
  });
  it("uncertain COMMIT and failed privacy-check COMMIT expose no authorizations", async () => {
    const f = await httpFixture(); f.pool.failCommit = "uncertain";
    expect((await f.request()).status).toBe(503);
    const retried: any = await (await f.request()).json(); expect(retried.events).toEqual([]);
    const g = await httpFixture();
    g.pool.afterNextCommit = async () => { g.pool.failCommit = "rollback"; };
    expect((await g.request()).status).toBe(503);
    const later: any = await (await g.request()).json(); expect(later.events).toEqual([]);
  });
  it("withdrawal/deletion before the dispatch check expose no authorizations", async () => {
    const f = await httpFixture();
    f.pool.afterNextCommit = async () => { await f.withdraw(); };
    const denied = await f.request(); expect(denied.status).toBe(403);
    const body: any = await denied.json(); expect(body.events).toEqual([]);
    const g = await httpFixture();
    g.pool.afterNextCommit = async () => { g.deleteOwner(); };
    expect((await g.request()).status).toBe(503);
    expect(g.pool.rows.has(AF_OWNER)).toBe(false);
  });
});
