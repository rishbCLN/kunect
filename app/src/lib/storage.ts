// Small values kept on the phone (session token, server address, whether the intro was seen).
// The session token sits in the phone's secure storage (Keychain on iOS, Keystore on Android).
// Items stay readable after the phone's first unlock since it started, so the background share
// can still read the session while the phone is locked in a pocket.
import * as SecureStore from "expo-secure-store";

const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export const storage = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value, OPTIONS),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
