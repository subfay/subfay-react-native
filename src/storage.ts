/**
 * Persistence for the customer token and the last known entitlement snapshot.
 *
 * AsyncStorage is deliberately not a hard dependency. Apps run this SDK under
 * Expo Go, bare React Native, and react-native-web, and not all of them have it
 * installed. The SDK resolves it if present, accepts an explicit implementation
 * if you have your own (MMKV, SecureStore, a test double), and falls back to
 * memory so nothing crashes when neither is available.
 */

export interface SubfayStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/**
 * In-memory fallback. State is lost when the app restarts, which means the user
 * is re-identified on next launch rather than resuming from cache.
 */
export class MemoryStorage implements SubfayStorage {
  private store = new Map<string, string>();

  async getItem(key: string): Promise<string | null> {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.store.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.store.delete(key);
  }
}

/**
 * Tries to load @react-native-async-storage/async-storage without making it a
 * static import, so bundlers do not fail the build when it is absent.
 */
export function detectStorage(): SubfayStorage {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@react-native-async-storage/async-storage');
    const candidate = mod?.default ?? mod;

    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      return candidate as SubfayStorage;
    }
  } catch {
    // Not installed — fall through to memory.
  }

  return new MemoryStorage();
}
