import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import {
  notifyScreenCache,
  readScreenCache,
  subscribeScreenCache,
  touchScreenCache,
  writeScreenCache,
} from "./screenCache";

/**
 * Binds a screen to the shared screen cache.
 *
 * Fresh entries are served without touching the network. Stale or missing
 * entries trigger a load in the background; when the fresh result is
 * deep-equal to what is already shown, only the timestamp moves, so the
 * screen does not re-render. A failed first load ends the loading state;
 * a failed refresh leaves the shown copy alone.
 */
export interface CachePolicy {
  isFresh: (savedAt: number) => boolean;
  maxAgeMs?: number;
  revalidateOnFocus?: boolean;
  sessionOnly?: boolean;
}

export function freshFor(windowMs: number): (savedAt: number) => boolean {
  return (savedAt) => Date.now() - savedAt < windowMs;
}

const running = new Map<string, Promise<void>>();
const failed = new Set<string>();
const followUps = new Set<string>();

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

export function revalidateResource<T>(
  key: string,
  load: () => Promise<T>,
  options: { force?: boolean; persist?: boolean } = {},
): Promise<void> {
  const persist = options.persist ?? true;
  const current = running.get(key);
  if (current) {
    if (!options.force || followUps.has(key)) return current;
    followUps.add(key);
    return current.then(() => {
      followUps.delete(key);
      return revalidateResource(key, load, { persist });
    });
  }

  const task = load()
    .then((data) => {
      const recovered = failed.delete(key);
      const existing = readScreenCache<T>(key);
      const comparable = existing && (persist || existing.sessionOnly);
      if (comparable && deepEqual(existing.data, data)) {
        touchScreenCache(key);
        if (recovered) notifyScreenCache(key);
        return;
      }
      writeScreenCache(key, data, { persist });
    })
    .catch(() => {
      if (failed.has(key)) return;
      failed.add(key);
      notifyScreenCache(key);
    })
    .finally(() => {
      running.delete(key);
    });
  running.set(key, task);
  return task;
}

export function useCachedResource<T>(
  key: string,
  load: () => Promise<T>,
  policy: CachePolicy,
): { data: T | undefined; isLoading: boolean } {
  const loadRef = useRef(load);
  loadRef.current = load;
  const policyRef = useRef(policy);
  policyRef.current = policy;

  const subscribe = useCallback(
    (listener: () => void) => subscribeScreenCache(key, listener),
    [key],
  );
  const entry = useSyncExternalStore(subscribe, () => readScreenCache<T>(key));
  const hasFailed = useSyncExternalStore(subscribe, () => failed.has(key));

  useEffect(() => {
    const check = () => {
      const { isFresh, sessionOnly } = policyRef.current;
      const current = readScreenCache(key);
      const usableNow = current && (!sessionOnly || current.sessionOnly);
      if (!usableNow || !isFresh(current.savedAt)) {
        void revalidateResource(key, () => loadRef.current(), {
          persist: !sessionOnly,
        });
      }
    };
    check();
    if (!policyRef.current.revalidateOnFocus) return;
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [key]);

  const usable =
    entry &&
    (!policy.sessionOnly || entry.sessionOnly) &&
    (!policy.maxAgeMs || Date.now() - entry.savedAt <= policy.maxAgeMs)
      ? entry
      : undefined;
  return { data: usable?.data, isLoading: !usable && !hasFailed };
}