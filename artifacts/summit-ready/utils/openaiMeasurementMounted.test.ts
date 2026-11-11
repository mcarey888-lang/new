import React from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "user_A" as string | null, run: vi.fn(), listeners: new Set<() => void>(),
  snapshot: { version: 1, openai: true } as any, settled: true, foreground: undefined as any,
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner, isLoaded: true, getToken: token }) }));
const token = async () => "synthetic";
vi.mock("react-native", () => ({ AppState: { addEventListener: (_: string, cb: any) => {
  f.foreground = cb; return { remove: vi.fn() };
} } }));
vi.mock("@/lib/privacy", () => ({
  privacyReady: Promise.resolve(), privacySnapshot: () => f.snapshot, privacyChoiceSettled: () => f.settled,
  subscribePrivacy: (cb: () => void) => { f.listeners.add(cb); return () => f.listeners.delete(cb); },
}));
vi.mock("@/lib/openaiMeasurement", () => ({ runOpenAIMeasurement: f.run }));
import { OpenAIMeasurementGate } from "../components/OpenAIMeasurementGate";
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.owner = "user_A"; f.run.mockReset(); f.run.mockResolvedValue(undefined);
  f.listeners.clear(); f.settled = true;
});
describe("mounted non-blocking measurement observer (synthetic auth, no native/provider calls)", () => {
  it("renders essential children immediately even while measurement is slow", async () => {
    f.run.mockImplementation(() => new Promise(() => {}));
    let tree: any;
    await act(async () => { tree = create(React.createElement(OpenAIMeasurementGate, null,
      React.createElement("sign-in-and-purchase-content"))); });
    expect(tree.toJSON().type).toBe("sign-in-and-purchase-content");
    await act(async () => tree.unmount());
  });
  it("invalidates old account and privacy snapshots, aborts pending work, and removes observers", async () => {
    let tree: any;
    const view = () => React.createElement(OpenAIMeasurementGate, null, React.createElement("app"));
    await act(async () => { tree = create(view()); });
    const first = f.run.mock.calls.at(-1)![0];
    expect(first.current()).toBe(true);
    f.owner = "user_B";
    await act(async () => tree.update(view()));
    expect(first.current()).toBe(false); expect(first.signal.aborted).toBe(true);
    const second = f.run.mock.calls.at(-1)![0];
    f.snapshot = { version: 1, openai: false };
    await act(async () => f.listeners.forEach(cb => cb()));
    expect(second.current()).toBe(false); expect(second.signal.aborted).toBe(true);
    f.owner = null;
    await act(async () => tree.update(view()));
    expect(f.run.mock.calls.at(-1)![0].owner).toBeNull();
    await act(async () => tree.unmount());
    expect(f.listeners.size).toBe(0);
  });
  it("an uncommitted preference write aborts prior work without sending another grant", async () => {
    let tree: any;
    await act(async () => { tree = create(React.createElement(OpenAIMeasurementGate, null, React.createElement("app"))); });
    const previous = f.run.mock.calls.at(-1)![0];
    const count = f.run.mock.calls.length;
    f.settled = false;
    await act(async () => f.listeners.forEach(cb => cb()));
    expect(previous.signal.aborted).toBe(true); expect(f.run).toHaveBeenCalledTimes(count);
    f.settled = true;
    await act(async () => f.listeners.forEach(cb => cb()));
    expect(f.run).toHaveBeenCalledTimes(count + 1);
    await act(async () => tree.unmount());
  });
});
