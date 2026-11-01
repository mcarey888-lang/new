import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  rows: new Map<string, string>(),
  active: 3,
  query: vi.fn(),
  approved: null as string | null,
}));
vi.mock("@workspace/db", () => ({
  pool: {
    connect: async () => ({ query: fake.query, release: vi.fn() }),
    query: (...args: unknown[]) => fake.query(...args),
  },
  db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) },
  cachedMountains: { data: "data", slug: "slug" },
}));
vi.mock("../services/mountain/canonicalMountainIdentity.js", () => ({
  getCanonicalMountainById: async (id: string) => ({
    id, name: "Skiddaw", region: "Lake District", country: "UK",
  }),
  resolveCanonicalMountainIdentity: vi.fn(),
}));
vi.mock("../services/artwork/approvedMountainBatch.js", () => ({
  approvedBatchHero: async () => fake.approved,
}));
vi.mock("../lib/logger.js", () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

import {
  autoMountainHeroCacheKey,
  drainMountainAutoHeroQueue,
  getMountainAutoHeroStatus,
  requestMountainAutoHero,
  startMountainAutoHeroQueue,
  type MountainAutoHeroRecord,
} from "../services/artwork/mountainAutoHeroService.js";

const id = "f035f006-c2e1-43b4-b1bd-cce2221072ee";
const record = (mountainId = id) =>
  JSON.parse(fake.rows.get(autoMountainHeroCacheKey(mountainId))!) as MountainAutoHeroRecord;
const settle = async () => { for (let n = 0; n < 30; n++) await Promise.resolve(); };

beforeEach(() => {
  fake.rows.clear();
  fake.active = 3;
  fake.approved = null;
  fake.query.mockReset().mockImplementation(async (sql: string, params: string[] = []) => {
    if (sql.includes("COUNT(*)")) {
      const count = sql.includes("IS DISTINCT FROM") ? fake.active
        : [...fake.rows.values()].filter(value => JSON.parse(value).phase === "queued").length;
      return { rows: [{ count }] };
    }
    if (sql.includes("SELECT slug, data")) {
      return { rows: [...fake.rows.entries()]
        .filter(([, value]) => JSON.parse(value).phase === "queued")
        .slice(0, Number(params[1])).map(([slug, data]) => ({ slug, data })) };
    }
    if (sql.includes("SELECT data")) {
      const data = fake.rows.get(params[0]!);
      return { rows: data ? [{ data }] : [] };
    }
    if (sql.includes("INSERT INTO") || sql.startsWith("UPDATE public.cached_mountains SET data")) {
      fake.rows.set(params[0]!, params[1]!);
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
});

describe("persisted first-open mountain artwork queue (no paid provider calls)", () => {
  it("accepts a first open while workers are full and reuses its job across users", async () => {
    const first = await requestMountainAutoHero(id, "user-a", "192.0.2.1");
    await settle();
    const second = await requestMountainAutoHero(id, "user-b", "192.0.2.2");
    await settle();
    expect(second).toEqual(first);
    expect(record().phase).toBe("queued");
    expect(fake.rows.size).toBe(1);
    expect(await getMountainAutoHeroStatus(id)).toEqual({
      status: "generating", jobId: record().jobId,
    });
  });

  it("does not impose the old two-images-per-user daily cap", async () => {
    for (const suffix of ["ee", "ef", "ed", "ec"]) {
      await requestMountainAutoHero(id.slice(0, -2) + suffix, "same-user", "192.0.2.1");
      await settle();
    }
    expect(fake.rows.size).toBe(4);
    expect(fake.query.mock.calls.some(([sql]) => String(sql).includes("mountain-auto-rate:user"))).toBe(false);
  });

  it("claims only available slots and starts work after commit, leaving other jobs saved", async () => {
    for (const suffix of ["ee", "ef", "ed"]) {
      await requestMountainAutoHero(id.slice(0, -2) + suffix, "user", "192.0.2.1");
      await settle();
    }
    fake.active = 2;
    const run = vi.fn(async () => {
      expect(fake.query.mock.calls.at(-1)?.[0]).toBe("COMMIT");
    });
    await drainMountainAutoHeroQueue(run);
    expect(run).toHaveBeenCalledTimes(1);
    const [claimedId, jobId] = run.mock.calls[0] as unknown as [string, string];
    expect(record(claimedId)).toMatchObject({ status: "generating", jobId });
    expect(record(claimedId).phase).toBeUndefined();
    expect(record(claimedId).startedAt).toBeTruthy();
    expect([...fake.rows.values()].filter(value => JSON.parse(value).phase === "queued")).toHaveLength(2);
    expect(fake.query.mock.calls.some(([sql]) => String(sql).includes("pg_advisory_xact_lock"))).toBe(true);
  });

  it("never expires a waiting job as though it were a crashed generator", async () => {
    fake.rows.set(autoMountainHeroCacheKey(id), JSON.stringify({
      status: "generating", phase: "queued", jobId: "saved-job",
      updatedAt: "2025-01-01T00:00:00Z",
    }));
    expect(await getMountainAutoHeroStatus(id)).toEqual({ status: "generating", jobId: "saved-job" });
    expect(record().phase).toBe("queued");
  });

  it("returns approved artwork without admitting a generation", async () => {
    fake.approved = "approved-image";
    expect(await requestMountainAutoHero(id, "user", "192.0.2.1")).toMatchObject({ status: "ready" });
    expect(fake.rows.size).toBe(0);
    expect(fake.query).not.toHaveBeenCalled();
  });

  it("keeps bounded backlog protection with an explicit retry delay", async () => {
    for (let n = 0; n < 500; n++) fake.rows.set(`queued-${n}`, JSON.stringify({ phase: "queued" }));
    await expect(requestMountainAutoHero(id, "user", "192.0.2.1"))
      .rejects.toMatchObject({ statusCode: 503, retryAfterSeconds: 60 });
    expect(fake.rows.has(autoMountainHeroCacheKey(id))).toBe(false);
  });

  it("resumes dispatch on startup and periodically without an open screen", async () => {
    vi.useFakeTimers();
    try {
      const stop = startMountainAutoHeroQueue();
      await settle();
      const calls = fake.query.mock.calls.length;
      await vi.advanceTimersByTimeAsync(20_000);
      expect(fake.query.mock.calls.length).toBeGreaterThan(calls);
      stop();
      await settle();
      const stoppedCalls = fake.query.mock.calls.length;
      await vi.advanceTimersByTimeAsync(40_000);
      expect(fake.query).toHaveBeenCalledTimes(stoppedCalls);
    } finally {
      vi.useRealTimers();
    }
  });
});
