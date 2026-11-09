import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createOfflineOwnerStore } from "./offlineRecordingOwner";
import { clerkTokenStoragePrefix } from "./clerkTokenStorage";

const key = `${clerkTokenStoragePrefix(process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY)}recording_owner`;
const revokedKey = `${key}_revoked`;

export const offlineOwner = createOfflineOwnerStore({
  async getItemAsync(name) {
    // A durable non-secret denial marker survives a failed Keychain deletion.
    // Failure to read either store never enables local account access.
    if (await AsyncStorage.getItem(revokedKey) !== null) return null;
    return SecureStore.getItemAsync(name);
  },
  async setItemAsync(name, value) {
    await SecureStore.setItemAsync(name, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
    await AsyncStorage.removeItem(revokedKey);
  },
  async deleteItemAsync(name) {
    let deniedDurably = false;
    try { await AsyncStorage.setItem(revokedKey, "1"); deniedDurably = true; } catch {}
    try { await SecureStore.deleteItemAsync(name); deniedDurably = true; } catch {}
    if (!deniedDurably) throw new Error("Could not revoke local recording access");
  },
}, key);
