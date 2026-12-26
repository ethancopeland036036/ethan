import * as SecureStore from 'expo-secure-store';

/**
 * Keeps the guest session in the iOS Keychain / Android Keystore. A session is larger than the
 * 2 KB some devices allow per item, so it is stored in pieces.
 */
const SIZE = 1800;
const safe = (k: string) => k.replace(/[^\w.-]/g, '_');
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    try {
      const n = Number(await SecureStore.getItemAsync(`${safe(key)}.n`, opts));
      if (!n) return null;
      const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(`${safe(key)}.${i}`, opts)));
      return parts.every((p) => p !== null) ? parts.join('') : null;
    } catch {
      return null; // e.g. the keystore was reset by restoring a backup: start a new guest session
    }
  },
  async setItem(key: string, value: string): Promise<void> {
    const old = Number(await SecureStore.getItemAsync(`${safe(key)}.n`, opts).catch(() => null)) || 0;
    const n = Math.ceil(value.length / SIZE);
    for (let i = 0; i < n; i++) await SecureStore.setItemAsync(`${safe(key)}.${i}`, value.slice(i * SIZE, (i + 1) * SIZE), opts);
    await SecureStore.setItemAsync(`${safe(key)}.n`, String(n), opts);
    for (let i = n; i < old; i++) await SecureStore.deleteItemAsync(`${safe(key)}.${i}`, opts);
  },
  async removeItem(key: string): Promise<void> {
    const n = Number(await SecureStore.getItemAsync(`${safe(key)}.n`, opts).catch(() => null)) || 0;
    await SecureStore.deleteItemAsync(`${safe(key)}.n`, opts);
    for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${safe(key)}.${i}`, opts);
  },
};
