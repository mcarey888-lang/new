import Constants from "expo-constants";
import { Platform } from "react-native";

/** Expo Go has no RNFirebase native module. Do not even evaluate its JS module:
 * Metro can show a native-module error overlay despite a caught import failure.
 * Installed native builds retain the existing consent-gated Firebase path.
 */
export function nativeAnalyticsAvailable(): boolean {
  return Platform.OS !== "web"
    && Constants.executionEnvironment !== "storeClient"
    && Constants.appOwnership !== "expo";
}
