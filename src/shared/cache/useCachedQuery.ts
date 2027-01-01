import { useEffect, useRef, useState } from "react";
import { queryCache } from "./queryCache";

/**
 * Reads a page payload from the shared query cache and keeps it fresh in the
 * background (stale-while-revalidate). The first render already sees a cached
 * payload so a page visited before paints without a loading state.
 */
export function useCachedQuery<T>(
  cacheKey: string | null,
  load: () => Promise<T>,
  staleTimeMs: number,
): { data: T | null; loading: boolean } {
  const cached = cacheKey ? queryCache.get<T>(cacheKey) : undefined;
  const [data, setData] = useState<T | null>(cached ?? null);
  const [loading, setLoading] = useState<boolean>(!cached && Boolean(cacheKey));
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!cacheKey) {
      setData(null);
      setLoading(false);
      return;
    }
    const initial = queryCache.get<T>(cacheKey);
    setData(initial ?? null);
    setLoading(!initial);

    let active = true;
    const unsubscribe = queryCache.subscribe<T>(cacheKey, (updated) => {
      if (!active) return;
      setData(updated);
      setLoading(false);
    });
    void queryCache
      .fetchWithSwr(cacheKey, () => loadRef.current(), { staleTimeMs })
      .then(({ data: result }) => {
        if (!active) return;
        setData(result);
        setLoading(false);
      })
      .catch(() => {
        if (!active || queryCache.get(cacheKey)) return;
        setData(null);
        setLoading(false);
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [cacheKey, staleTimeMs]);

  return { data, loading };
}
