import { useCallback, useEffect } from "react";
import { Alert, BackHandler, Platform } from "react-native";
import { useFocusEffect, useNavigation, usePreventRemove } from "@react-navigation/native";

/** Protect unsaved selection/forms, not committed offline sync work. */
export function useLegacyExitGuard(dirty: boolean, hasLocalScreen: boolean, onLocalBack: () => void) {
  const navigation = useNavigation();
  const requestLeave = useCallback((leave: () => void) => {
    if (!dirty) { leave(); return; }
    if (Platform.OS === "web") {
      if (window.confirm("Discard this entry? Your unsaved changes will be lost.")) leave();
      return;
    }
    Alert.alert("Discard this entry?", "Your unsaved changes will be lost.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: leave },
    ]);
  }, [dirty]);
  usePreventRemove(dirty, ({ data }) => requestLeave(() => navigation.dispatch(data.action)));
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!hasLocalScreen) return false;
      requestLeave(onLocalBack);
      return true;
    });
    return () => sub.remove();
  }, [hasLocalScreen, onLocalBack, requestLeave]));
  useEffect(() => {
    if (Platform.OS !== "web" || !dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  return { requestLeave };
}
