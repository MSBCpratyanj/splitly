import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * Small key/value storage. On phones it's the secure store (Keychain / Keystore).
 * The web preview (used for development only) has no secure store, so it falls back to localStorage.
 */
export const storage = {
  get: (key: string): Promise<string | null> =>
    Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItemAsync(key),
  set: (key: string, value: string): Promise<void> =>
    Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.setItem(key, value)) : SecureStore.setItemAsync(key, value),
  remove: (key: string): Promise<void> =>
    Platform.OS === "web" ? Promise.resolve(globalThis.localStorage?.removeItem(key)) : SecureStore.deleteItemAsync(key),
};
export const WELCOME_SEEN = "splitly_welcome_seen";
