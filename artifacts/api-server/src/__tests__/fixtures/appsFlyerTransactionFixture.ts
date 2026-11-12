import type { Pool } from "pg";
import { vi } from "vitest";
import { appsFlyerStore, createAppsFlyerMeasurement, AF_CONSENT_VERSION,
  type AppsFlyerBoundary } from "../../services/appsFlyerPreparation";
import { emptyMeasurement, type MeasurementState } from "../../services/openaiMeasurement";
import type { AppsFlyerState } from "../../services/appsFlyerState";

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const AF_NOW = 1_800_000_000_000;
export const AF_OWNER = "user_SYNTHETIC";
export const AF_INPUT = { allowed: true, generation: "00000000-0000-4000-8000-000000000001",
  choiceAt: AF_NOW, consentVersion: AF_CONSENT_VERSION,
  uid: "1800000000000-1234567", installedAt: AF_NOW - 1000 };

/** Fake pg wire, NOT a database. Runs the REAL postgresMeasurementStore and
 * appsFlyerStore against transactional copies. UPDATE/save is not durability.
 * Models try-advisory exclusion, rollback, acknowledged/uncertain commits and
 * deletion ledger. No socket, credentials, pool creation or provider access. */
export class SyntheticMeasurementPool {
  rows = new Map<string, MeasurementState & { appsFlyer?: AppsFlyerState }>();
  claims = new Map<string, string>();
  deleted = new Set<string>();
  locks = new Map<string, symbol>();
  trace: string[] = [];
  commits = 0;
  failCommit: "rollback" | "uncertain" | null = null;
  beforeNextCommit?: () => Promise<void>;
  afterNextCommit?: () => Promise<void>;
  releases: boolean[] = [];
  asPool() { return this as unknown as Pool; }

  async connect() {
    const pool = this, id = Symbol("synthetic-client");
    let rowWrites = new Map<string, MeasurementState>(), claimWrites = new Map<string, string>();
    const held = new Set<string>();
    const unlock = () => {
      for (const key of held) if (pool.locks.get(key) === id) pool.locks.delete(key);
      held.clear();
    };
    return {
      async query(sql: string, args: any[] = []): Promise<{ rows: any[] }> {
        if (sql === "BEGIN") { pool.trace.push("BEGIN"); return { rows: [] }; }
        if (sql === "ROLLBACK") {
          pool.trace.push("ROLLBACK"); rowWrites.clear(); claimWrites.clear(); unlock();
          return { rows: [] };
        }
        if (sql === "COMMIT") {
          pool.trace.push("COMMIT:start");
          const before = pool.beforeNextCommit; pool.beforeNextCommit = undefined;
          if (before) await before();
          const failure = pool.failCommit; pool.failCommit = null;
          if (failure === "rollback") {
            pool.trace.push("COMMIT:rejected");
            throw new Error("Synthetic commit failure, before persistence");
          }
          for (const [owner, state] of rowWrites) pool.rows.set(owner, clone(state));
          for (const [key, owner] of claimWrites) pool.claims.set(key, owner);
          rowWrites.clear(); claimWrites.clear(); pool.commits++; unlock();
          pool.trace.push(failure === "uncertain" ? "COMMIT:uncertain-persisted" : "COMMIT:ok");
          if (failure === "uncertain") throw new Error("Synthetic lost commit acknowledgement");
          const after = pool.afterNextCommit; pool.afterNextCommit = undefined;
          if (after) await after();
          return { rows: [] };
        }
        if (sql.includes("pg_try_advisory_xact_lock")) {
          const key = args[0] as string;
          if (pool.locks.has(key) && pool.locks.get(key) !== id) return { rows: [{ acquired: false }] };
          pool.locks.set(key, id); held.add(key); return { rows: [{ acquired: true }] };
        }
        if (sql.includes("FROM privacy_deletion_jobs")) {
          return { rows: pool.deleted.has(args[0]) ? [{ exists: 1 }] : [] };
        }
        if (sql.includes("INSERT INTO openai_measurement_clicks")) {
          const [key, owner] = args as [string, string];
          const existing = claimWrites.get(key) ?? pool.claims.get(key);
          if (existing && existing !== owner) return { rows: [] };
          claimWrites.set(key, owner); return { rows: [{ click_key: key }] };
        }
        if (sql.includes("INSERT INTO openai_measurement ")) {
          const [owner, json] = args;
          if (!pool.rows.has(owner) && !rowWrites.has(owner)) rowWrites.set(owner, JSON.parse(json));
          return { rows: [] };
        }
        if (sql.includes("SELECT state FROM openai_measurement")) {
          const state = rowWrites.get(args[0]) ?? pool.rows.get(args[0]);
          if (!state) throw new Error("Synthetic state missing");
          return { rows: [{ state: clone(state) }] };
        }
        if (sql.includes("UPDATE openai_measurement SET state")) {
          rowWrites.set(args[0], JSON.parse(args[1])); pool.trace.push("UPDATE");
          return { rows: [] };
        }
        throw new Error("Unexpected synthetic SQL");
      },
      release(discard = false) { pool.releases.push(discard); unlock(); },
    };
  }
}

export function transactionFixture() {
  const pool = new SyntheticMeasurementPool();
  const store = appsFlyerStore(pool.asPool());
  let current = true, enabled = true;
  const send = vi.fn(async (_uid: string, event: any, _signal: AbortSignal) => {
    pool.trace.push(`SEND:${event.id}`);
    if (pool.locks.size) throw new Error("Sender ran inside a transaction");
  });
  const boundary: AppsFlyerBoundary = { ...store, now: () => AF_NOW,
    enabled: () => enabled, revenueCatApp: "appSYNTHETIC",
    products: new Set(["summit_ready_premium_monthly:monthly-base"]), send,
    userCreatedAt: async () => AF_NOW - 500,
    verifiedInstall: async (owner, uid) => ({ owner, uid, app: "uk.summitready.app",
      mediaSource: "openai_int", installedAt: AF_NOW - 1000, firstInstall: true, reengagement: false }),
  };
  const service = createAppsFlyerMeasurement(boundary);
  const abort = new AbortController();
  const confirm = () => service.confirm(AF_OWNER, AF_INPUT, () => current, abort.signal);
  const withdraw = () => service.confirm(AF_OWNER, {
    ...AF_INPUT, allowed: false, generation: "00000000-0000-4000-8000-000000000002",
  }, () => true, new AbortController().signal);
  const deleteOwner = () => {
    pool.deleted.add(AF_OWNER); pool.rows.delete(AF_OWNER);
    for (const [key, owner] of pool.claims) if (owner === AF_OWNER) pool.claims.delete(key);
  };
  const other = emptyMeasurement(); pool.rows.set("user_OTHER", clone(other));
  return { pool, store, boundary, service, send, abort, confirm, withdraw, deleteOwner, other,
    switchOwner: () => { current = false; }, disable: () => { enabled = false; } };
}
