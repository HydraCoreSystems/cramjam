import * as SecureStore from "expo-secure-store";
export const keychain = {
  // A failed read is "nothing stored", so startup lands signed out instead of aborting.
  get: async (key: string): Promise<string | null> => { try { return await SecureStore.getItemAsync(key) } catch { return null } },
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
