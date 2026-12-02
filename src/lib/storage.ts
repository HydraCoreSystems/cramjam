import storage from "expo-sqlite/kv-store";
export const appStorage = {
  // Reads never throw: a database that fails to open or read behaves as an empty one.
  get: async <T>(key: string, fallback: T): Promise<T> => { try { const raw = await storage.getItem(key); if (!raw) return fallback; return JSON.parse(raw) as T } catch { return fallback } },
  set: async (key: string, value: unknown) => storage.setItem(key, JSON.stringify(value)),
  remove: (key: string) => storage.removeItem(key),
  /** Raw string copy, used by the counter so both of its homes hold the same text. */
  getString: async (key: string): Promise<string | null> => { try { return await storage.getItem(key) } catch { return null } },
  setString: (key: string, value: string) => storage.setItem(key, value),
};
