import { useAuth } from "@clerk/expo";
import React, { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { privacyReady, privacySnapshot, privacyChoiceSettled, subscribePrivacy } from "@/lib/privacy";
import { runOpenAIMeasurement } from "@/lib/openaiMeasurement";

/** An observer, not an authentication/entitlement gate. Never delays children. */
export function OpenAIMeasurementGate({ children }: { children: React.ReactNode }) {
  const { userId, isLoaded, getToken } = useAuth();
  const ownerRef = useRef<string | null>(null);
  ownerRef.current = isLoaded ? userId ?? null : null;
  useEffect(() => {
    const owner = isLoaded ? userId ?? null : null;
    let active = true;
    let controller: AbortController | undefined;
    const reconcile = () => {
      controller?.abort();
      if (!privacyChoiceSettled()) return; // Never emit from an uncommitted consent write.
      controller = new AbortController();
      const snapshot = privacySnapshot();
      void runOpenAIMeasurement({
        owner, choice: snapshot, signal: controller.signal, getToken: () => getToken(),
        current: () => active && ownerRef.current === owner && privacySnapshot() === snapshot,
      });
    };
    void privacyReady.then(() => { if (active) reconcile(); });
    const unsubscribe = subscribePrivacy(reconcile);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") reconcile();
    });
    return () => { active = false; controller?.abort(); unsubscribe(); subscription.remove(); };
  }, [userId, isLoaded, getToken]);
  return <>{children}</>;
}
