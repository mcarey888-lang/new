import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/expo";
import NetInfo from "@react-native-community/netinfo";
import { Platform, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { AppProvider, useApp } from "@/context/AppContext";
import { LocalRecordingContext } from "../context/LocalRecordingContext";
import { offlineOwner } from "@/utils/offlineOwnerRuntime";
import { T } from "@/constants/theme";
import HikeTrackingScreen from "@/app/hike-tracking";

const localQueries = new QueryClient({ defaultOptions: { queries: { retry: false } } });

function HydratedRecorder() {
  const { isLoading } = useApp();
  return isLoading
    ? <Text style={{ color: T.text, padding: 24 }}>Restoring local recordings…</Text>
    : <HikeTrackingScreen />;
}

/**
 * A deliberately limited escape from auth bootstrap, NOT an offline sign-in.
 * Never mounts subscriptions, paid screens, remote maps or server sync bridges.
 */
export function OfflineRecordingGate({ children }: { children: React.ReactNode }) {
  const auth = useAuth();
  const [owner, setOwner] = useState<string | null>(null);
  const [ownerChecked, setOwnerChecked] = useState(false);
  const [offline, setOffline] = useState(false);
  const [networkChecked, setNetworkChecked] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [screen, setScreen] = useState(0);
  const [finished, setFinished] = useState(false);
  const lastAuthenticated = useRef<string | null>(null);
  const onlineAppOpened = useRef(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    let active = true;
    void offlineOwner.read().then(value => {
      if (active) { setOwner(value); setOwnerChecked(true); }
    });
    const unsubscribe = NetInfo.addEventListener(state => {
      if (active) {
        setNetworkChecked(true);
        setOffline(state.isConnected === false || state.isInternetReachable === false);
      }
    });
    const revoke = offlineOwner.subscribe(() => {
      setOwner(null); setSelected(null); localQueries.clear();
    });
    return () => { active = false; unsubscribe(); revoke(); };
  }, []);
  useEffect(() => {
    if (Platform.OS === "web" || !auth.isLoaded) return;
    if (!auth.userId) {
      if (lastAuthenticated.current) {
        lastAuthenticated.current = null;
        void offlineOwner.clear().catch(() => {});
      }
      return;
    }
    lastAuthenticated.current = auth.userId;
    let active = true;
    void offlineOwner.remember(auth.userId).then(() => offlineOwner.read()).then(value => {
      if (active) setOwner(value);
    }).catch(() => { if (active) setOwner(null); });
    return () => { active = false; };
  }, [auth.isLoaded, auth.userId]);
  useEffect(() => {
    if (auth.isLoaded && networkChecked && !offline && !selected)
      onlineAppOpened.current = true;
  }, [auth.isLoaded, networkChecked, offline, selected]);

  // Never carry A's local screen into B's authenticated session.
  const mismatch = !!selected && !!auth.userId && auth.userId !== selected;
  if (Platform.OS === "web") return <>{children}</>;
  // Losing signal during an ordinary hike must NEVER replace its mounted
  // recorder. The escape hatch is for cold startup, not a connectivity router.
  if (onlineAppOpened.current && !selected) return <>{children}</>;
  if (offline && ownerChecked && !owner && !selected && !auth.userId) return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: T.bg, padding: 24, justifyContent: "center" }}>
        <Text style={{ color: T.text, fontSize: 24 }}>Connect once to enable offline recording</Text>
        <Text style={{ color: T.textMuted, marginTop: 20 }}>
          This installation has no remembered recording account. Open this updated app while signed in and online first. Signing in for the first time requires a connection.
        </Text>
      </SafeAreaView>
    </SafeAreaProvider>
  );
  if (selected && !mismatch) return (
    <LocalRecordingContext.Provider value={{
      owner: selected,
      leave: () => { setFinished(true); setScreen(value => value + 1); },
    }}>
      <SafeAreaProvider>
        <QueryClientProvider client={localQueries}>
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardProvider>
              {finished ? (
                <SafeAreaView style={{ flex: 1, backgroundColor: T.bg, padding: 24 }}>
                  <Text style={{ color: T.text, fontSize: 22 }}>Local recorder</Text>
                  <Text style={{ color: T.textMuted, marginVertical: 20 }}>
                    Any saved hike stays on this device under its original account. Reconnect and sign in to that account to sync and view your hike history. Maps and paid features are not available here.
                  </Text>
                  <TouchableOpacity onPress={() => setFinished(false)} accessibilityRole="button">
                    <Text style={{ color: T.green, paddingVertical: 20 }}>Record another free hike</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setSelected(null)} accessibilityRole="button">
                    <Text style={{ color: T.green }}>Return to sign-in / app</Text>
                  </TouchableOpacity>
                </SafeAreaView>
              ) : <AppProvider key={`${selected}:${screen}`}><HydratedRecorder /></AppProvider>}
            </KeyboardProvider>
          </GestureHandlerRootView>
        </QueryClientProvider>
      </SafeAreaProvider>
    </LocalRecordingContext.Provider>
  );
  if (owner && (!auth.userId || auth.userId === owner) && (offline || !auth.isLoaded)) return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: T.bg, padding: 24, justifyContent: "center" }}>
        <Text style={{ color: T.text, fontSize: 24 }}>Record without a connection</Text>
        <Text style={{ color: T.textMuted, marginVertical: 20 }}>
          {offline ? "You’re offline." : "Your online session is still connecting."} You can record a free hike for the last account used on this device. This does not sign you in. Saved routes and maps need a connection; your GPS recording does not.
        </Text>
        <TouchableOpacity onPress={() => { setFinished(false); setSelected(owner); }} accessibilityRole="button">
          <Text style={{ color: T.green, paddingVertical: 20 }}>Open mapless GPS recorder</Text>
        </TouchableOpacity>
        {!offline && children}
      </SafeAreaView>
    </SafeAreaProvider>
  );
  return <>{children}</>;
}
