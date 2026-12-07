import React, { useEffect, useState } from "react";
import { Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams } from "expo-router";
import { readPendingSummits, visiblePendingSummits } from "@/utils/pendingSummits";
import { BASECAMP, TYPE } from "@/constants/tokens";

/** Only anonymous draft copy, never another signed-in owner's selection. */
export function PendingSummitNotice() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    if (returnTo === "summit-selection") void readPendingSummits(AsyncStorage).then(raw => {
      const draft = visiblePendingSummits(raw, null);
      if (live && draft && !draft.saved) setNames(draft.entries.map(e => e.peak.name));
    }).catch(() => {});
    return () => { live = false; };
  }, [returnTo]);
  return names.length ? <Text accessibilityLiveRegion="polite" style={{ ...TYPE.body, color: BASECAMP.text, marginBottom: 14 }}>
    Selected, not saved: {names.join(", ")}. After signing in, review and save to your account. No payment details needed.
  </Text> : null;
}
