export type OfflineQueueKind = 'substation_visit' | 'system_load';

export type OfflineQueueItem = {
  id: string;
  kind: OfflineQueueKind;
  unitId: number;
  label: string;
  path: string;
  method: 'PUT' | 'POST';
  body: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  attempts: number;
  lastError: string | null;
  conflict?: boolean;
};

type CacheRecord = {
  key: string;
  value: unknown;
  updatedAt: number;
};

const DB_NAME = 'berauload_offline_v1';
const DB_VERSION = 1;
const STORE_CACHE = 'cache';
const STORE_QUEUE = 'queue';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB tidak tersedia'));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const store = db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error || new Error('Gagal membuka IndexedDB'));
      };
    });
  }
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function cacheSet(key: string, value: unknown): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_CACHE, 'readwrite');
    const record: CacheRecord = { key, value, updatedAt: Date.now() };
    await reqToPromise(tx.objectStore(STORE_CACHE).put(record));
  } catch {
    // Ignore storage quota or private-mode errors silently.
  }
}

export async function cacheGet<T = unknown>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_CACHE, 'readonly');
    const record = await reqToPromise<CacheRecord | undefined>(tx.objectStore(STORE_CACHE).get(key));
    return record ? (record.value as T) : null;
  } catch {
    return null;
  }
}

export async function queuePut(item: OfflineQueueItem): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_QUEUE, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_QUEUE).put(item));
}

export async function queueGet(id: string): Promise<OfflineQueueItem | null> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_QUEUE, 'readonly');
    const item = await reqToPromise<OfflineQueueItem | undefined>(tx.objectStore(STORE_QUEUE).get(id));
    return item ?? null;
  } catch {
    return null;
  }
}

export async function queueDelete(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_QUEUE, 'readwrite');
  await reqToPromise(tx.objectStore(STORE_QUEUE).delete(id));
}

export async function queueList(): Promise<OfflineQueueItem[]> {
  try {
    const db = await openDb();
    const tx = db.transaction(STORE_QUEUE, 'readonly');
    const items = await reqToPromise<OfflineQueueItem[]>(tx.objectStore(STORE_QUEUE).getAll());
    return items.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}
