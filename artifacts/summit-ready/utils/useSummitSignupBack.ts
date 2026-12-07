import { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import { readPendingSummits, visiblePendingSummits } from "./pendingSummits";

/** Same anonymous visibility boundary as the selected-summit signup notice. */
export async function hasSignupSummitReview(
  storage: Parameters<typeof readPendingSummits>[0],
  returnTo: unknown,
): Promise<boolean> {
  if (returnTo !== "summit-selection") return false;
  try {
    const draft = visiblePendingSummits(await readPendingSummits(storage), null);
    return !!draft && !draft.saved && draft.entries.length > 0;
  } catch { return false; }
}

/** URL + durable local selection, not browser history, survives signup reload. */
export function useSummitSignupBack() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigating = useRef(false);
  const current = useRef<unknown>(returnTo);
  current.current = returnTo;
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    let active = true;
    void hasSignupSummitReview(AsyncStorage, returnTo).then(value => {
      if (active) setAvailable(value);
    });
    return () => { active = false; alive.current = false; };
  }, [returnTo]);

  async function back() {
    if (navigating.current) return;
    navigating.current = true;
    setBusy(true);
    const origin = returnTo;
    try {
      // Recheck at the tap: storage may have been cleared or expired since render.
      const review = await hasSignupSummitReview(AsyncStorage, origin);
      if (!alive.current || current.current !== origin) return;
      setAvailable(review);
      if (review) router.replace("/add-summits?review=1");
      else if (router.canGoBack()) router.back();
      else router.replace("/");
    } finally {
      navigating.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return {
    back, busy,
    label: returnTo === "summit-selection" && available ? "Back to selected summit review" : "Back",
  };
}
