/**
 * Lightweight, zero-dependency IndexedDB key-value store compatible with
 * the existing `"localforage"` / `"keyvaluepairs"` schema used by APW snapshots.
 *
 * Falls back transparently to an in-memory Map when `indexedDB` is unavailable
 * or blocked (e.g., strict private browsing modes, WebViews, or unit test sandboxes).
 */

const DB_NAME = "localforage";
const STORE_NAME = "keyvaluepairs";

const memoryFallback = new Map<string, unknown>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDatabase(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === "undefined" || !indexedDB) {
    return Promise.resolve(null);
  }

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const nextVersion = (db.version || 1) + 1;
          db.close();
          try {
            const upgradeReq = indexedDB.open(DB_NAME, nextVersion);
            upgradeReq.onupgradeneeded = () => {
              const upgradedDb = upgradeReq.result;
              if (!upgradedDb.objectStoreNames.contains(STORE_NAME)) {
                upgradedDb.createObjectStore(STORE_NAME);
              }
            };
            upgradeReq.onsuccess = () => {
              const upgradedDb = upgradeReq.result;
              upgradedDb.onversionchange = () => {
                upgradedDb.close();
                dbPromise = null;
              };
              resolve(upgradedDb);
            };
            upgradeReq.onerror = () => resolve(null);
            upgradeReq.onblocked = () => resolve(null);
          } catch {
            resolve(null);
          }
          return;
        }
        resolve(db);
      };
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function getItem<T>(key: string): Promise<T | null> {
  const db = await openDatabase();
  if (!db) {
    return (memoryFallback.has(key) ? (memoryFallback.get(key) as T) : null) ?? null;
  }

  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result as T | undefined;
        if (val !== undefined) {
          resolve(val);
        } else if (memoryFallback.has(key)) {
          resolve((memoryFallback.get(key) as T) ?? null);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => {
        resolve((memoryFallback.get(key) as T | undefined) ?? null);
      };
    } catch {
      resolve((memoryFallback.get(key) as T | undefined) ?? null);
    }
  });
}

export async function setItem<T>(key: string, value: T): Promise<T> {
  const db = await openDatabase();
  if (!db) {
    memoryFallback.set(key, value);
    return value;
  }

  return new Promise<T>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => {
        memoryFallback.delete(key);
        resolve(value);
      };
      tx.onerror = () => {
        memoryFallback.set(key, value);
        resolve(value);
      };
      tx.onabort = () => {
        memoryFallback.set(key, value);
        resolve(value);
      };
    } catch {
      memoryFallback.set(key, value);
      resolve(value);
    }
  });
}

export async function removeItem(key: string): Promise<void> {
  memoryFallback.delete(key);
  const db = await openDatabase();
  if (!db) return;

  return new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function resetIdbCacheForTests(): void {
  memoryFallback.clear();
  dbPromise = null;
}

export const idbCache = {
  getItem,
  setItem,
  removeItem,
  resetIdbCacheForTests,
};
