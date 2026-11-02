import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({
  rows: new Map<string, any>(), local: new Map<string, string>(),
  transactions: 0, fail: false, conflict: null as any, log: vi.fn(),
  db: { transaction: vi.fn() },
}));
vi.mock("@workspace/db", () => ({ db: h.db }));
vi.mock("@clerk/express", () => ({ getAuth: (req: any) => ({ userId: req.syntheticOwner }) }));
vi.mock("../middlewares/requireAuth.js", () => ({
  requireAuth: () => (req: any, res: any, next: () => void) =>
    req.syntheticOwner ? next() : res.status(401).json({ error: "Authentication required" }),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => h.local.get(key) ?? null,
  setItem: async (key: string, value: string) => { h.local.set(key, value); },
  removeItem: async (key: string) => { h.local.delete(key); },
} }));
vi.mock("../../../summit-ready/lib/query-client", () => ({
  getApiUrl: () => "https://synthetic.invalid/",
}));
import router from "../routes/recorded-hikes";
import { recordedHikeBackups } from "@workspace/db/schema";
import { enqueueSyncPending, readOutbox, retrySyncOutbox, privateHikeBackupStatus } from
  "../../../summit-ready/utils/syncOutbox";

// Execute actual Express route middleware + handler. No socket, SQL engine,
// provider or network. Only persistence/auth transport edges are synthetic.
const put = (router as any).stack.find((layer: any) => layer.route?.path === "/recorded-hikes" &&
  layer.route.methods.put).route.stack.map((layer: any) => layer.handle);
async function dispatch(body: any, owner: string | null) {
  let status = 200, result: any, advance = false;
  const req: any = { body, syntheticOwner: owner, log: { error: h.log } };
  const res: any = {
    status(value: number) { status = value; return res; },
    json(value: any) { result = value; return res; },
  };
  await put[0](req, res, () => { advance = true; });
  if (advance) await put[1](req, res);
  return new Response(JSON.stringify(result), { status });
}
const revision = "2026-11-01T10:00:00.000Z";
const snapshot = { id: "handler-hike", name: "Synthetic private recording",
  date: revision, distance: 3, elevationGain: 100, timeTaken: 1000, notes: "" };
const payload = { hikeId: snapshot.id, revision, snapshot };
const token = (sub: string) => `fixture.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.fixture`;
const key = `handler-a:${snapshot.id}`;
async function queue(body = payload) {
  await enqueueSyncPending("handler-a", {
    id: `private-hike:${snapshot.id}`, kind: "private-hike",
    method: "PUT", url: "https://synthetic.invalid/recorded-hikes", body,
  });
}

describe("actual recording handler commit / lost acknowledgment", () => {
  beforeEach(() => {
    h.rows.clear(); h.local.clear(); h.transactions = 0; h.fail = false;
    h.conflict = null; h.log.mockReset();
    h.db.transaction.mockImplementation(async (action: any) => {
      h.transactions++;
      if (h.fail) throw Error("synthetic transaction failure");
      return action({
        insert(table: unknown) {
          expect(table).toBe(recordedHikeBackups);
          return { values(value: any) {
            return { onConflictDoUpdate(conflict: any) {
              h.conflict = conflict;
              return { returning: async () => {
                const rowKey = `${value.ownerUserId}:${value.hikeId}`;
                const old = h.rows.get(rowKey);
                if (old?.deletedAt || old?.revision > value.revision) return [];
                h.rows.set(rowKey, { ...value });
                return [{ revision: value.revision }];
              } };
            } };
          } };
        },
      });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("retries a committed lost acknowledgment through the real outbox/handler without duplicate records", async () => {
    let attempts = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, options: any) => {
      const jwt = options.headers.Authorization.replace("Bearer ", "");
      const owner = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).sub;
      const response = await dispatch(JSON.parse(options.body), owner);
      if (++attempts === 1) { expect(response.status).toBe(200); throw Error("synthetic lost acknowledgment"); }
      return response;
    }));
    await queue();
    await retrySyncOutbox("handler-a", async () => token("handler-a"));
    expect(h.rows.size).toBe(1);
    expect((await readOutbox("handler-a"))[0].state).toBe("failed");
    expect((await privateHikeBackupStatus("handler-a", snapshot.id, revision)).state).not.toBe("synced");
    await retrySyncOutbox("handler-a", async () => token("handler-b"));
    expect(attempts).toBe(1);
    await Promise.all([1, 2, 3].map(() => retrySyncOutbox("handler-a", async () => token("handler-a"))));
    expect(attempts).toBe(2);
    expect(h.rows.size).toBe(1);
    expect(h.rows.get(key).snapshot).toEqual(snapshot);
    expect(await readOutbox("handler-a")).toEqual([]);
    expect((await privateHikeBackupStatus("handler-a", snapshot.id, revision)).state).toBe("synced");
    expect(h.conflict.target).toEqual([recordedHikeBackups.ownerUserId, recordedHikeBackups.hikeId]);
    const sql = new PgDialect().sqlToQuery(h.conflict.setWhere);
    expect(sql.sql).toContain('is null');
    expect(sql.sql).toContain('<=');
    expect(sql.params).toContain(revision);
  });

  it("keeps tombstoned/newer server recordings unchanged and refuses stale acknowledgments", async () => {
    for (const row of [{ ...payload, deletedAt: revision }, {
      ...payload, revision: "2026-11-02T10:00:00.000Z",
    }]) {
      h.rows.set(key, row);
      const response = await dispatch(payload, "handler-a");
      expect(response.status).toBe(409);
      expect(h.rows.get(key)).toBe(row);
    }
  });

  it("rejects missing identity and invalid payload before opening any transaction", async () => {
    expect((await dispatch(payload, null)).status).toBe(401);
    expect((await dispatch({ ...payload, hikeId: "wrong-id" }, "handler-a")).status).toBe(400);
    expect(h.transactions).toBe(0); expect(h.rows.size).toBe(0);
  });

  it("retains local pending data after transaction failure and acknowledges only a later success", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: unknown, options: any) =>
      dispatch(JSON.parse(options.body), "handler-a")));
    await queue(); h.fail = true;
    await retrySyncOutbox("handler-a", async () => token("handler-a"));
    expect(h.rows.size).toBe(0);
    expect((await readOutbox("handler-a"))[0].state).toBe("failed");
    h.fail = false;
    await retrySyncOutbox("handler-a", async () => token("handler-a"));
    expect(h.rows.size).toBe(1);
    expect(await readOutbox("handler-a")).toEqual([]);
    expect(h.log).toHaveBeenCalledTimes(1);
  });
});
