/**
 * Screen-level cache: an in-memory map in front of a small IndexedDB store.
 *
 * Reads hit memory first. Writes land in memory immediately and are flushed
 * to disk in batches shortly after (session-only entries never leave the
 * tab). On startup the persisted entries are hydrated back in, dropping
 * anything older than a week or malformed.
 */

export interface ScreenCacheEntry<T = unknown> {
  data: T;
  savedAt: number;
  sessionOnly?: boolean;
}

const DB_NAME = "air_screen_cache_v1";
const STORE_NAME = "entries";
const MAX_ENTRY_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const HYDRATION_BUDGET_MS = 250;
const FLUSH_DELAY_MS = 400;

const memory = new Map<string, ScreenCacheEntry>();
const watchers = new Map<string, Set<() => void>>();
/** Entries awaiting a disk write; `null` means "delete from disk". */
const outbox = new Map<string, ScreenCacheEntry | null>();

let dbHandle: Promise<IDBDatabase> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let hydration: Promise<void> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("indexeddb unavailable"));
  }
  dbHandle ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => {
        dbHandle = null;
      };
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
    request.onerror = () => {
      dbHandle = null;
      reject(request.error);
    };
  });
  return dbHandle;
}

function ping(key: string): void {
  watchers.get(key)?.forEach((listener) => listener());
}

function pingEverything(): void {
  for (const bucket of watchers.values()) {
    bucket.forEach((listener) => listener());
  }
}

function queueFlush(): void {
  if (flushTimer !== null) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void drainOutbox();
  }, FLUSH_DELAY_MS);
}

async function drainOutbox(): Promise<void> {
  if (outbox.size === 0) return;
  const batch = [...outbox];
  outbox.clear();
  try {
    const store = (await openDatabase())
      .transaction(STORE_NAME, "readwrite")
      .objectStore(STORE_NAME);
    for (const [key, entry] of batch) {
      try {
        if (entry) store.put(entry, key);
        else store.delete(key);
      } catch {
        // a single bad write must not lose the rest of the batch
      }
    }
  } catch {
    // disk unavailable: memory keeps serving this session
  }
}

async function loadPersisted(): Promise<void> {
  const db = await openDatabase();
  const rows = await new Promise<Array<[string, ScreenCacheEntry]>>(
    (resolve, reject) => {
      const collected: Array<[string, ScreenCacheEntry]> = [];
      const cursor = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).openCursor();
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current) {
          resolve(collected);
          return;
        }
        collected.push([String(current.key), current.value as ScreenCacheEntry]);
        current.continue();
      };
      cursor.onerror = () => reject(cursor.error);
    },
  );
  const now = Date.now();
  let foundStale = false;
  for (const [key, entry] of rows) {
    if (!entry || typeof entry.savedAt !== "number" || now - entry.savedAt > MAX_ENTRY_AGE_MS) {
      outbox.set(key, null);
      foundStale = true;
      continue;
    }
    if (memory.has(key)) continue; // fresher in-memory copy wins
    memory.set(key, entry);
    ping(key);
  }
  if (foundStale) queueFlush();
}

export function hydrateScreenCache(): Promise<void> {
  hydration ??= Promise.race([
    loadPersisted().catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, HYDRATION_BUDGET_MS)),
  ]);
  return hydration;
}

export function readScreenCache<T>(key: string): ScreenCacheEntry<T> | undefined {
  return memory.get(key) as ScreenCacheEntry<T> | undefined;
}

export function writeScreenCache<T>(
  key: string,
  data: T,
  { persist = true }: { persist?: boolean } = {},
): ScreenCacheEntry<T> {
  const entry: ScreenCacheEntry<T> = { data, savedAt: Date.now() };
  if (!persist) entry.sessionOnly = true;
  memory.set(key, entry);
  outbox.set(key, persist ? entry : null);
  queueFlush();
  ping(key);
  return entry;
}

/** Refreshes an entry's timestamp without changing its contents. */
export function touchScreenCache(key: string): void {
  const entry = memory.get(key);
  if (!entry) return;
  entry.savedAt = Date.now();
  if (entry.sessionOnly) return;
  outbox.set(key, entry);
  queueFlush();
}

export function subscribeScreenCache(key: string, listener: () => void): () => void {
  let bucket = watchers.get(key);
  if (!bucket) {
    bucket = new Set();
    watchers.set(key, bucket);
  }
  bucket.add(listener);
  return () => {
    bucket.delete(listener);
    if (bucket.size === 0) watchers.delete(key);
  };
}

export function notifyScreenCache(key: string): void {
  ping(key);
}

function wipeStore(): void {
  void openDatabase()
    .then((db) => {
      db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).clear();
    })
    .catch(() => undefined);
}

export function clearScreenCache(): void {
  memory.clear();
  outbox.clear();
  pingEverything();
  wipeStore();
}

export function clearPersistedScreenCache(): void {
  outbox.clear();
  wipeStore();
}

export function getScreenCacheStats(): { count: number } {
  return { count: memory.size };
}