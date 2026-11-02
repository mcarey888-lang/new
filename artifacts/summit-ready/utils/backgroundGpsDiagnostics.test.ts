import { describe, expect, it, vi } from "vitest";
import { createBackgroundGpsDiagnostics, gpsWarningKey, GPS_WARNING_TEXT } from "./backgroundGpsDiagnostics";
import { batchStorageKey } from "./hikeReliability";

function fixture() {
  const disk = new Map<string, string>();
  const report = vi.fn();
  const store = {
    getItem: vi.fn(async (key: string) => disk.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => { disk.set(key, value); }),
    removeItem: vi.fn(async (key: string) => { disk.delete(key); }),
  };
  const gps = createBackgroundGpsDiagnostics(store, report, () => 1234);
  let active: { userId: string; routeId: string; status: string } | null =
    { userId: "synthetic-a", routeId: "recording-a", status: "tracking" };
  const readActive = vi.fn(async () => active);
  const input = { data: { locations: [{
    timestamp: 1000, coords: { latitude: 1, longitude: 2, altitude: 3, speed: 0, accuracy: 4 },
  }] } };
  return { disk, report, store, gps, input, readActive,
    setActive: (value: typeof active) => { active = value; } };
}
describe("background GPS failure injection (private local fixtures)", () => {
  it("reports task errors only as a fixed code and warns only the matching owner/recording", async () => {
    const f = fixture();
    await f.gps.handle({ error: new Error("secret/location/provider data must not escape") },
      f.readActive, batchStorageKey);
    expect(await f.gps.read("synthetic-a", "recording-a")).toMatchObject({ codes: ["background-task-error"] });
    expect(await f.gps.read("synthetic-b", "recording-a")).toBeNull();
    expect(await f.gps.read("synthetic-a", "recording-b")).toBeNull();
    expect(f.report.mock.calls).toEqual([["background-task-error"]]);
    const diagnostic = f.disk.get(gpsWarningKey("synthetic-a", "recording-a"))!;
    expect(JSON.parse(diagnostic)).toEqual({
      codes: ["background-task-error"], firstAt: 1234, dismissed: false,
    });
    expect(diagnostic).not.toMatch(/latitude|longitude|synthetic-a|recording-a|secret/);
  });
  it("retains points in memory on write failure and reuses the exact batch on retry", async () => {
    const f = fixture();
    f.store.setItem.mockRejectedValueOnce(new Error("synthetic disk failure"));
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    const firstBatchKey = f.store.setItem.mock.calls[0][0];
    expect(await f.gps.read("synthetic-a", "recording-a")).not.toBeNull();
    await f.gps.retry("synthetic-a", "recording-a", f.readActive);
    const points = JSON.parse(f.disk.get(firstBatchKey)!);
    expect(points.points).toEqual([{ lat: 1, lon: 2, alt: 3, ts: 1000, speed: 0, acc: 4 }]);
    expect(f.store.setItem.mock.calls.filter(([key]) => key === firstBatchKey)).toHaveLength(2);
    // Success of one write does NOT claim the recording recovered.
    expect(await f.gps.read("synthetic-a", "recording-a")).not.toBeNull();
    expect(GPS_WARNING_TEXT).toContain("Recovery has not been verified");
  });
  it("still warns from memory if the entire storage subsystem fails", async () => {
    const f = fixture();
    f.store.getItem.mockRejectedValue(new Error("synthetic storage unavailable"));
    f.store.setItem.mockRejectedValue(new Error("synthetic storage unavailable"));
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    expect(await f.gps.read("synthetic-a", "recording-a")).not.toBeNull();
    expect(await f.gps.read("synthetic-b", "recording-a")).toBeNull();
  });
  it("deduplicates repeated warnings, persists dismissal and does not clear points", async () => {
    const f = fixture();
    for (let i = 0; i < 4; i++)
      await f.gps.handle({ error: true }, f.readActive, batchStorageKey);
    expect(f.report).toHaveBeenCalledTimes(1);
    await f.gps.dismiss("synthetic-a", "recording-a");
    await f.gps.handle({ error: true }, f.readActive, batchStorageKey);
    expect(await f.gps.read("synthetic-a", "recording-a")).toBeNull();
    const restarted = createBackgroundGpsDiagnostics(f.store, f.report);
    expect(await restarted.read("synthetic-a", "recording-a")).toBeNull();
    expect(f.report).toHaveBeenCalledTimes(1);
    expect(f.store.removeItem).not.toHaveBeenCalled();
  });
  it("shows a new failure kind after a prior warning was dismissed", async () => {
    const f = fixture();
    await f.gps.handle({ error: true }, f.readActive, batchStorageKey);
    await f.gps.dismiss("synthetic-a", "recording-a");
    f.store.setItem.mockRejectedValueOnce(new Error("synthetic disk failure"));
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    expect(await f.gps.read("synthetic-a", "recording-a")).toMatchObject({
      codes: ["background-task-error", "point-storage-error"],
    });
  });
  it("cannot flush the former owner's retained points into a new recording", async () => {
    const f = fixture();
    f.store.setItem.mockRejectedValueOnce(new Error("synthetic disk failure"));
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    f.store.setItem.mockClear();
    f.setActive({ userId: "synthetic-b", routeId: "recording-b", status: "tracking" });
    await f.gps.retry("synthetic-a", "recording-a", f.readActive);
    expect(f.store.setItem).not.toHaveBeenCalled();
    f.setActive({ userId: "synthetic-a", routeId: "recording-a", status: "tracking" });
    await f.gps.retry("synthetic-a", "recording-a", f.readActive);
    expect(f.store.setItem).toHaveBeenCalledTimes(1);
  });
  it("does not resurrect batches from a delayed write after discard/switch", async () => {
    const f = fixture();
    f.store.setItem.mockImplementationOnce(async (key, value) => {
      f.disk.set(key, value); f.setActive(null);
    });
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    expect(f.store.removeItem).toHaveBeenCalledTimes(1);
    expect(f.disk.size).toBe(0);
  });
  it("does not attribute an unreadable checkpoint to a guessed owner", async () => {
    const f = fixture();
    f.readActive.mockRejectedValue(new Error("private unreadable checkpoint"));
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    expect(f.report.mock.calls).toEqual([["checkpoint-read-error"]]);
    expect(await f.gps.read("synthetic-a", "recording-a")).toBeNull();
    expect(f.store.setItem).not.toHaveBeenCalled();
  });
  it("keeps valid points supplied with a task error and leaves prior batches untouched", async () => {
    const f = fixture();
    f.disk.set("unrelated-existing-batch", "keep");
    await f.gps.handle({ ...f.input, error: true }, f.readActive, batchStorageKey);
    expect(f.disk.get("unrelated-existing-batch")).toBe("keep");
    expect([...f.disk.values()].some(value => value.includes('"ts":1000'))).toBe(true);
  });
  it("ignores unowned legacy checkpoints", async () => {
    const f = fixture();
    await f.gps.handle(f.input, async () => ({ routeId: "legacy", status: "tracking" }), batchStorageKey);
    expect(f.store.setItem).not.toHaveBeenCalled();
  });
  it("offers memory-only points to their owner and keeps them until checkpoint acknowledgment", async () => {
    const f = fixture();
    f.store.setItem.mockRejectedValue(new Error("synthetic disk failure"));
    await f.gps.handle(f.input, f.readActive, batchStorageKey);
    const retained = await f.gps.retained("synthetic-a", "recording-a", f.readActive);
    expect(retained).toHaveLength(1);
    expect(await f.gps.retained("synthetic-b", "recording-a", f.readActive)).toEqual([]);
    // Reading or failing a checkpoint does not acknowledge recoverable evidence.
    expect(await f.gps.retained("synthetic-a", "recording-a", f.readActive)).toEqual(retained);
    await f.gps.acknowledgeRetained("synthetic-a", "recording-a", [retained[0].id]);
    expect(await f.gps.retained("synthetic-a", "recording-a", f.readActive)).toEqual([]);
    expect(await f.gps.read("synthetic-a", "recording-a")).not.toBeNull();
  });
  it("keeps valid points when a malformed fix accompanies them", async () => {
    const f = fixture();
    await f.gps.handle({ data: { locations: [...f.input.data.locations, {} as any] } },
      f.readActive, batchStorageKey);
    expect(f.report.mock.calls).toEqual([["background-task-error"]]);
    const batch = [...f.disk.values()].map(value => JSON.parse(value)).find(value => value.points);
    expect(batch.points).toHaveLength(1);
  });
});
