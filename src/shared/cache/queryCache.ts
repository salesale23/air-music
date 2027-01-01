/**
 * In-memory stale-while-revalidate cache for fetched data.
 *
 * Each key carries its own freshness and garbage-collection windows.
 * Concurrent fetches for one key share a single in-flight promise; stale
 * hits are returned immediately while a background refresh runs.
 */

interface Slot<T> {
  value: T;
  storedAt: number;
  freshMs: number;
  keepMs: number;
}

const DEFAULT_FRESH_MS = 5 * 60 * 1000;
const DEFAULT_KEEP_MS = 30 * 60 * 1000;

export interface FetchOutcome<T> {
  data: T;
  fromCache: boolean;
}

export interface CacheStats {
  count: number;
  bytes: number;
}

class MemoryCache {
  private readonly slots = new Map<string, Slot<unknown>>();
  private readonly watchers = new Map<string, Set<(data: unknown) => void>>();
  private readonly pending = new Map<string, Promise<unknown>>();

  get<T>(key: string): T | undefined {
    const slot = this.slots.get(key);
    if (!slot) return undefined;
    if (Date.now() - slot.storedAt > slot.keepMs) {
      this.slots.delete(key);
      return undefined;
    }
    return slot.value as T;
  }

  isStale(key: string): boolean {
    const slot = this.slots.get(key);
    return !slot || Date.now() - slot.storedAt > slot.freshMs;
  }

  set<T>(
    key: string,
    data: T,
    freshMs: number = DEFAULT_FRESH_MS,
    keepMs: number = DEFAULT_KEEP_MS,
  ): void {
    this.slots.set(key, { value: data, storedAt: Date.now(), freshMs, keepMs });
    const bucket = this.watchers.get(key);
    if (bucket) {
      for (const notify of bucket) notify(data);
    }
  }

  delete(key: string): void {
    this.slots.delete(key);
  }

  clear(): void {
    this.slots.clear();
    this.pending.clear();
  }

  stats(): CacheStats {
    let bytes = 0;
    for (const [key, slot] of this.slots) {
      bytes += key.length * 2;
      try {
        bytes += JSON.stringify(slot.value ?? {}).length * 2;
      } catch {
        bytes += 512;
      }
    }
    return { count: this.slots.size, bytes };
  }

  /** @deprecated alias kept for existing callers */
  getStats(): CacheStats {
    return this.stats();
  }

  subscribe<T>(key: string, listener: (data: T) => void): () => void {
    let bucket = this.watchers.get(key);
    if (!bucket) {
      bucket = new Set();
      this.watchers.set(key, bucket);
    }
    bucket.add(listener as (data: unknown) => void);
    return () => {
      bucket.delete(listener as (data: unknown) => void);
      if (bucket.size === 0) this.watchers.delete(key);
    };
  }

  async fetch<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: { freshMs?: number; keepMs?: number; force?: boolean } = {},
  ): Promise<FetchOutcome<T>> {
    const freshMs = options.freshMs ?? DEFAULT_FRESH_MS;
    const keepMs = options.keepMs ?? DEFAULT_KEEP_MS;
    const cached = this.get<T>(key);
    if (cached !== undefined && !options.force) {
      if (this.isStale(key)) {
        void this.refresh(key, fetcher, freshMs, keepMs);
      }
      return { data: cached, fromCache: true };
    }
    const data = await this.shared(key, async () => {
      const value = await fetcher();
      this.set(key, value, freshMs, keepMs);
      return value;
    });
    return { data, fromCache: false };
  }

  /** @deprecated alias kept for existing callers */
  fetchWithSwr<T>(
    key: string,
    fetcher: () => Promise<T>,
    options: { staleTimeMs?: number; gcTimeMs?: number; force?: boolean } = {},
  ): Promise<FetchOutcome<T>> {
    return this.fetch(key, fetcher, {
      freshMs: options.staleTimeMs,
      keepMs: options.gcTimeMs,
      force: options.force,
    });
  }

  private shared<T>(key: string, run: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key) as Promise<T> | undefined;
    if (existing) return existing;
    const promise = (async () => {
      try {
        return await run();
      } finally {
        this.pending.delete(key);
      }
    })();
    this.pending.set(key, promise as Promise<unknown>);
    return promise;
  }

  private async refresh<T>(
    key: string,
    fetcher: () => Promise<T>,
    freshMs: number,
    keepMs: number,
  ): Promise<void> {
    if (this.pending.has(key)) return;
    await this.shared(key, async () => {
      try {
        const value = await fetcher();
        this.set(key, value, freshMs, keepMs);
      } catch {
        // stale copy stays on screen; the next fetch tries again
      }
    }).catch(() => undefined);
  }
}

export const queryCache = new MemoryCache();
export type { MemoryCache };