// Small values kept on the phone (session token, server address, whether the intro was seen).
// The session token sits in the phone's secure storage (Keychain on iOS, Keystore on Android).
import * as SecureStore from "expo-secure-store";

export const storage = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
