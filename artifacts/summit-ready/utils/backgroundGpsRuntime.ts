import AsyncStorage from "@react-native-async-storage/async-storage";
import { createBackgroundGpsDiagnostics } from "./backgroundGpsDiagnostics";

// Shared between the native task and foreground recorder. Never log raw errors.
export const backgroundGps = createBackgroundGpsDiagnostics(AsyncStorage, code => {
  console.warn("[gps-background]", code);
});
