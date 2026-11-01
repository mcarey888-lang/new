import { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const trainingFormRecoveryKey = (userId: string, form: string) =>
  `summitready_training_form_v1:${encodeURIComponent(userId)}:${form}`;

/** Only restore known fields with compatible types; never read another owner's key. */
export function parseTrainingFormRecovery<T extends Record<string, unknown>>(raw: string, defaults: T): T {
  const record = JSON.parse(raw);
  if (record?.version !== 1 || !record.values || typeof record.values !== "object") {
    throw new Error("Saved setup could not be restored.");
  }
  const restored = { ...defaults };
  for (const field of Object.keys(defaults) as Array<keyof T>) {
    const value = record.values[field];
    const original = defaults[field];
    const valid = original === null
      ? value === null || (typeof value === "number" && Number.isFinite(value)) ||
        (typeof value === "object" && !Array.isArray(value))
      : Array.isArray(original) ? Array.isArray(value)
      : typeof value === typeof original && (typeof value !== "number" || Number.isFinite(value));
    if (valid) restored[field] = value;
  }
  return restored;
}

/** In-progress answers only: does not activate a goal, plan or subscription. */
export function useTrainingFormRecovery<T extends Record<string, unknown>>(
  userId: string | null | undefined,
  form: string,
  values: T,
  restore: (values: T) => void,
  enabled = true,
) {
  const defaults = useRef(values);
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const queue = useRef(Promise.resolve());
  const previousKey = useRef<string | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = userId ? trainingFormRecoveryKey(userId, form) : null;

  useEffect(() => {
    let cancelled = false;
    setLoadedKey(null);
    setError(null);
    if (previousKey.current && previousKey.current !== key) restoreRef.current(defaults.current);
    previousKey.current = key;
    if (!key || !enabled) return;
    void AsyncStorage.getItem(key).then(raw => {
      if (cancelled) return;
      if (raw) restoreRef.current(parseTrainingFormRecovery(raw, defaults.current));
      setLoadedKey(key);
    }).catch(() => {
      if (!cancelled) {
        setError("We couldn’t restore your unfinished setup. You can continue, but check your answers.");
        setLoadedKey(key);
      }
    });
    return () => { cancelled = true; };
  }, [key, enabled]);

  const serialized = JSON.stringify({ version: 1, values });
  useEffect(() => {
    if (!key || loadedKey !== key || !enabled) return;
    // Serialise writes so a slower previous answer cannot overwrite the latest.
    queue.current = queue.current.then(() => AsyncStorage.setItem(key, serialized)).catch(() => {
      if (previousKey.current === key) setError("Your latest answers couldn’t be saved on this device. Keep this screen open and try again.");
    });
  }, [key, loadedKey, enabled, serialized]);

  async function clear() {
    if (!key) return;
    await queue.current;
    // Do not remove a newer edit made while the submitted snapshot was saving.
    const current = await AsyncStorage.getItem(key);
    if (current && current !== serialized) return;
    await AsyncStorage.removeItem(key);
    setLoadedKey(null);
  }
  return { ready: enabled && (!key || key === loadedKey), error, clear };
}
