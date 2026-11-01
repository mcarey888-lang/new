import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0, effects: [] as Array<() => void>, dirty: true,
  storage: new Map<string, string>(),
}));
vi.mock("react", () => ({
  useRef: (initial: unknown) => {
    const index = runtime.cursor++;
    return runtime.slots[index] ??= { current: initial };
  },
  useState: (initial: unknown) => {
    const index = runtime.cursor++;
    const slot = runtime.slots[index] ??= { value: initial };
    return [slot.value, (next: unknown) => {
      if (!Object.is(slot.value, next)) { slot.value = next; runtime.dirty = true; }
    }];
  },
  useEffect: (effect: () => void | (() => void), deps: unknown[]) => {
    const index = runtime.cursor++;
    const previous = runtime.slots[index];
    if (previous && deps.every((value, i) => Object.is(value, previous.deps[i]))) return;
    runtime.slots[index] = { deps, cleanup: undefined };
    runtime.effects.push(() => {
      previous?.cleanup?.();
      runtime.slots[index].cleanup = effect();
    });
  },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => runtime.storage.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => { runtime.storage.set(key, value); }),
    removeItem: vi.fn(async (key: string) => { runtime.storage.delete(key); }),
  },
}));
import AsyncStorage from "@react-native-async-storage/async-storage";
import { parseTrainingFormRecovery, trainingFormRecoveryKey, useTrainingFormRecovery } from "../hooks/useTrainingFormRecovery";

const defaults = { stepIndex: 0, mountainName: "", fitnessLevel: 0, availableDays: [] as number[] };
function harness() {
  let owner: string | null = "synthetic-a";
  let values = { ...defaults };
  let result!: ReturnType<typeof useTrainingFormRecovery<typeof defaults>>;
  async function settle() {
    for (let i = 0; i < 20; i++) {
      if (runtime.dirty) {
        runtime.dirty = false;
        runtime.cursor = 0;
        result = useTrainingFormRecovery(owner, "questionnaire", values, saved => {
          values = saved; runtime.dirty = true;
        });
        const effects = runtime.effects.splice(0);
        effects.forEach(effect => effect());
      }
      await Promise.resolve();
    }
  }
  return {
    settle, result: () => result, values: () => values,
    edit: (patch: Partial<typeof defaults>) => { values = { ...values, ...patch }; runtime.dirty = true; },
    owner: (next: string | null) => { owner = next; runtime.dirty = true; },
  };
}

beforeEach(() => {
  runtime.slots.forEach(slot => slot?.cleanup?.());
  runtime.slots = []; runtime.cursor = 0; runtime.effects = []; runtime.dirty = true;
  runtime.storage.clear(); vi.clearAllMocks();
});

describe("account-scoped training form recovery", () => {
  it("restores the exact questionnaire step and answers, then saves further edits", async () => {
    const key = trainingFormRecoveryKey("synthetic-a", "questionnaire");
    runtime.storage.set(key, JSON.stringify({ version: 1, values: { ...defaults, stepIndex: 4, mountainName: "Mont Blanc", fitnessLevel: 3 } }));
    const h = harness(); await h.settle();
    expect(h.result().ready).toBe(true);
    expect(h.values()).toMatchObject({ stepIndex: 4, mountainName: "Mont Blanc", fitnessLevel: 3 });
    h.edit({ stepIndex: 5, availableDays: [1, 4] }); await h.settle();
    expect(JSON.parse(runtime.storage.get(key)!).values).toMatchObject({ stepIndex: 5, availableDays: [1, 4] });
    expect([...runtime.storage.keys()]).toEqual([key]);
  });
  it("never copies another account's answers and never persists anonymous recovery", async () => {
    const h = harness(); await h.settle();
    h.edit({ mountainName: "Mont Blanc", stepIndex: 6 }); await h.settle();
    h.owner("synthetic-b"); await h.settle();
    expect(h.values()).toEqual(defaults);
    expect(runtime.storage.get(trainingFormRecoveryKey("synthetic-a", "questionnaire"))).toContain("Mont Blanc");
    expect(runtime.storage.get(trainingFormRecoveryKey("synthetic-b", "questionnaire"))).not.toContain("Mont Blanc");
    h.owner(null); await h.settle();
    expect(h.result().ready).toBe(true);
    expect([...runtime.storage.keys()].every(key => key.includes("synthetic-"))).toBe(true);
  });
  it("clears the completed snapshot but leaves a newer edit intact", async () => {
    const h = harness(); await h.settle();
    const old = h.result();
    h.edit({ mountainName: "Mont Blanc" }); await h.settle();
    await old.clear();
    const key = trainingFormRecoveryKey("synthetic-a", "questionnaire");
    expect(runtime.storage.get(key)).toContain("Mont Blanc");
    await h.result().clear();
    expect(runtime.storage.has(key)).toBe(false);
  });
  it("reports failed saves without activating a goal or modifying session/history keys", async () => {
    const h = harness(); await h.settle();
    vi.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error("synthetic storage failure"));
    h.edit({ mountainName: "Mont Blanc" }); await h.settle();
    expect(h.result().error).toMatch(/couldn’t be saved/);
    expect([...runtime.storage.keys()].every(key => key.startsWith("summitready_training_form_v1:"))).toBe(true);
  });
  it("validates the recovery envelope and ignores unknown fields or incompatible types", () => {
    expect(() => parseTrainingFormRecovery("broken", defaults)).toThrow();
    expect(() => parseTrainingFormRecovery('{"version":2}', defaults)).toThrow();
    expect(parseTrainingFormRecovery(JSON.stringify({ version: 1, values: {
      mountainName: 123, stepIndex: 3, fitnessLevel: 2, unknown: "discard",
    } }), defaults)).toEqual({ ...defaults, stepIndex: 3, fitnessLevel: 2 });
    expect(parseTrainingFormRecovery(JSON.stringify({ version: 1, values: {
      prefillBaseline: 42,
    } }), { prefillBaseline: null as number | null })).toEqual({ prefillBaseline: 42 });
  });
});
