import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@clerk/expo";
import { completedExpeditions } from "@/utils/legacyProfile";

/** Never briefly show the previous account's library during context hydration. */
export function useLegacyExpeditionCount(libraryVersion: unknown) {
  const { userId } = useAuth();
  const ownerRef = useRef(userId); ownerRef.current = userId;
  const [result, setResult] = useState<{ owner: string; count: number | null } | null>(null);
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    const owner = userId;
    if (owner) void AsyncStorage.getItem(`summitready_expeditions_${owner}`).then(raw => {
      if (!cancelled && ownerRef.current === owner) setResult({ owner, count: completedExpeditions(raw) });
    }).catch(() => {
      if (!cancelled && ownerRef.current === owner) setResult({ owner, count: null });
    });
    return () => { cancelled = true; };
  }, [userId, libraryVersion]));
  return userId && result?.owner === userId ? result.count : null;
}
