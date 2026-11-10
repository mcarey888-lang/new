import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { DeletionState } from "../services/accountDeletionFlow";
import { mergeErasureIdentifiers } from "../services/accountDeletionFlow";

const f = vi.hoisted(() => ({
  execute: vi.fn(), transaction: vi.fn(), connect: vi.fn(), crudConnect: vi.fn(),
  query: vi.fn(), release: vi.fn(), media: vi.fn(), list: vi.fn(),
  identity: vi.fn(), revenuecat: vi.fn(), auth: vi.fn(),
}));
vi.mock("@workspace/db", () => ({
  db: { execute: f.execute, transaction: f.transaction },
  privacyLockPool: { connect: f.connect }, pool: { connect: f.crudConnect },
}));
vi.mock("@clerk/express", () => ({
  getAuth: f.auth, clerkClient: { users: { deleteUser: f.identity } },
}));
vi.mock("../routes/community", () => ({
  deleteCommunityPhoto: f.media, listOwnedCommunityMedia: f.list,
}));
vi.mock("../services/membershipAccess", () => ({ deleteRevenueCatCustomer: f.revenuecat }));
import { deleteAccountHandler, eraseOwnedRecords, runAccountDeletion } from "../services/accountDeletion";

const dialect = new PgDialect();
function query(value: any) { return dialect.sqlToQuery(value); }
function state(): DeletionState {
  return { media: [], completed: ["media_inventory", "records", "identity"],
    providers: { firebase: "pending_review", reddit: "pending_review", revenuecat: "deleted" } };
}
const jobId = "12345678-1234-1234-1234-123456789012";
let saved: DeletionState[];
beforeEach(() => {
  vi.resetAllMocks();
  saved = [];
  f.connect.mockResolvedValue({ query: f.query, release: f.release });
  f.query.mockResolvedValue({ rows: [{ unlocked: true }] });
  f.list.mockResolvedValue([]);
  f.execute.mockImplementation(async value => {
    const q = query(value);
    if (q.sql.startsWith("SELECT id,state")) return { rows: [{ id: jobId, state: state() }] };
    if (q.sql.startsWith("UPDATE")) saved.push(JSON.parse(q.params[0] as string));
    return { rows: [] };
  });
});

describe("actual account deletion with disposable dependency boundaries", () => {
  it("concurrent deletions use only the bounded lock pool, leaving CRUD capacity for progress", async () => {
    // A finite synthetic lock pool queues excess calls like pg.Pool.
    let active = 0, peak = 0;
    const waiters: Array<() => void> = [];
    f.connect.mockImplementation(async () => {
      if (active === 3) await new Promise<void>(resolve => waiters.push(resolve));
      active++; peak = Math.max(peak, active);
      return { query: f.query, release: () => { active--; waiters.shift()?.(); } };
    });
    f.crudConnect.mockImplementation(() => { throw new Error("CRUD capacity consumed by a lock"); });
    await Promise.all(Array.from({ length: 20 }, (_, i) => runAccountDeletion(`synthetic-${i}`)));
    expect(peak).toBe(3);
    expect(active).toBe(0);
    expect(f.crudConnect).not.toHaveBeenCalled();
    expect(f.execute).toHaveBeenCalledTimes(20);
  });
  it("destroys a connection after unlock throws without replacing a saved result", async () => {
    f.query.mockResolvedValueOnce({ rows: [] }).mockRejectedValueOnce(new Error("private DB details"));
    expect((await runAccountDeletion("synthetic")).requestId).toBe(jobId);
    expect(f.release).toHaveBeenCalledWith(true);
  });
  it("destroys a connection if unlock does not positively confirm release", async () => {
    f.query.mockResolvedValue({ rows: [{ unlocked: false }] });
    await runAccountDeletion("synthetic");
    expect(f.release).toHaveBeenCalledWith(true);
  });
  it("preserves the original failure and destroys the connection after lock acquisition/release failure", async () => {
    f.query.mockRejectedValue(new Error("private lock failure"));
    await expect(runAccountDeletion("synthetic")).rejects.toThrow("Account erasure incomplete");
    expect(f.release).toHaveBeenCalledWith(true);
    expect(f.execute).not.toHaveBeenCalled();
  });
  it("returns healthy unlocked connections normally", async () => {
    await runAccountDeletion("synthetic");
    expect(f.release).toHaveBeenCalledWith(false);
  });
  it("checkpoints newly supplied pending-provider identifiers before a later failure", async () => {
    const pending = state();
    pending.completed = [];
    pending.erasureIdentifiers = { redditInstallationId: "first-evidence" };
    pending.providerEvidence = { reddit: { caseRef: "retained-case" } };
    f.execute.mockImplementation(async value => {
      const q = query(value);
      if (q.sql.startsWith("SELECT id,state")) return { rows: [{ id: jobId, state: pending }] };
      if (q.sql.startsWith("UPDATE")) saved.push(JSON.parse(q.params[0] as string));
      if (q.sql.startsWith("SELECT photo_path")) throw new Error("synthetic storage inventory failure");
      return { rows: [] };
    });
    await expect(runAccountDeletion("synthetic", {
      firebaseAppInstanceId: "new-firebase", redditInstallationId: "replacement",
    })).rejects.toThrow("Account erasure incomplete");
    expect(saved[0].erasureIdentifiers).toEqual({
      firebaseAppInstanceId: "new-firebase", redditInstallationId: "first-evidence",
    });
    expect(saved[0].providerEvidence).toEqual(pending.providerEvidence);
  });
  it("does not repeat completed record/identity cleanup on retries", async () => {
    await runAccountDeletion("synthetic");
    expect(f.transaction).not.toHaveBeenCalled();
    expect(f.identity).not.toHaveBeenCalled();
    expect(f.media).not.toHaveBeenCalled();
    expect(f.revenuecat).not.toHaveBeenCalled();
  });
  it("rejects guests before any pool, database or provider call", async () => {
    f.auth.mockReturnValue({ userId: null });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await deleteAccountHandler({} as any, res as any);
    expect(res.status).toHaveBeenCalledWith(401);
    for (const mock of [f.connect, f.crudConnect, f.execute, f.transaction, f.list, f.media, f.identity, f.revenuecat]) {
      expect(mock).not.toHaveBeenCalled();
    }
  });
  it("logs only fixed safe metadata, never nested provider/database details", async () => {
    const marker = "SYNTHETIC_PRIVATE_DETAIL";
    f.auth.mockReturnValue({ userId: "synthetic" });
    f.execute.mockRejectedValue(Object.assign(new Error(marker), {
      response: { data: marker }, cause: { query: marker, connection: marker },
    }));
    const log = { error: vi.fn() };
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await deleteAccountHandler({ body: {}, log } as any, res as any);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(log.error).toHaveBeenCalledWith(
      { event: "account_deletion_incomplete", requestRecorded: false },
      "Account deletion incomplete; request persistence must be checked before retry",
    );
    expect(JSON.stringify(log.error.mock.calls)).not.toContain(marker);
    expect(JSON.stringify(res.json.mock.calls)).not.toContain(marker);
  });
});

describe("pending-provider enrichment", () => {
  it("ignores unknown/invalid identifiers and resolved providers", () => {
    const s = state();
    s.providers.firebase = "deleted";
    expect(mergeErasureIdentifiers(s, {
      firebaseAppInstanceId: "do-not-repopulate", redditInstallationId: "bad space", unknown: "value",
    })).toBe(false);
    expect(s.erasureIdentifiers).toBeUndefined();
    s.providers.reddit = "retained_lawfully";
    expect(mergeErasureIdentifiers(s, { redditInstallationId: "no" })).toBe(false);
  });
  it("keeps prior identifiers and provider evidence unchanged", () => {
    const s = state();
    s.erasureIdentifiers = { redditInstallationId: "original" };
    s.providerEvidence = { reddit: { caseRef: "case-original", basis: "review" } };
    const before = structuredClone(s);
    expect(mergeErasureIdentifiers(s, { redditInstallationId: "new" })).toBe(false);
    expect(s).toEqual(before);
  });
});

describe("actual erasure SQL against synthetic schema inventories", () => {
  it.each([false, true])("deletes direct-owner legacy GPS with optional ownership link present=%s, never another owner", async linked => {
    const columns = [
      ["tracked_hill_sessions", "user_id"],
      ...(linked ? [["tracked_hill_sessions", "canonical_activity_id"], ["canonical_activities", "id"], ["canonical_activities", "owner_user_id"]] : []),
    ];
    const rows = [{ user_id: "synthetic-owner" }, { user_id: "synthetic-other" }];
    const statements: ReturnType<typeof query>[] = [];
    const execute = vi.fn(async value => {
      const q = query(value); statements.push(q);
      if (q.sql.includes("information_schema")) return { rows: columns.map(([table_name, column_name]) => ({ table_name, column_name })) };
      if (q.sql.startsWith("DELETE FROM tracked_hill_sessions")) {
        expect(q.sql).toContain("user_id=$1");
        expect(q.params.every(p => p === "synthetic-owner")).toBe(true);
        for (let i = rows.length - 1; i >= 0; i--) if (rows[i].user_id === q.params[0]) rows.splice(i, 1);
      }
      return { rows: [] };
    });
    f.transaction.mockImplementation(async fn => fn({ execute }));
    await eraseOwnedRecords("synthetic-owner");
    expect(rows).toEqual([{ user_id: "synthetic-other" }]);
    const gps = statements.find(q => q.sql.startsWith("DELETE FROM tracked_hill_sessions"))!;
    expect(gps.sql.includes("canonical_activity_id")).toBe(linked);
    if (linked) expect(statements.findIndex(q => q.sql.startsWith("DELETE FROM tracked_hill_sessions")))
      .toBeLessThan(statements.findIndex(q => q.sql.startsWith('DELETE FROM "canonical_activities"')));
  });
  it("does not reference absent direct owner or canonical columns", async () => {
    const execute = vi.fn(async () => ({ rows: [{ table_name: "tracked_hill_sessions", column_name: "canonical_activity_id" }] }));
    f.transaction.mockImplementation(async fn => fn({ execute }));
    await eraseOwnedRecords("synthetic");
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
