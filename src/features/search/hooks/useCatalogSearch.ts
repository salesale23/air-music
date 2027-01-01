import { useCallback, useEffect, useRef, useState } from "react";

export interface CatalogSearchOptions {
  enabled?: boolean;
  limit?: number;
  debounceMs?: number;
}

export interface CatalogSearchResult<T> {
  items: T[];
  loading: boolean;
  hasLoaded: boolean;
  error: Error | null;
  partialWarning?: string;
  runNow: () => void;
}

interface CatalogSearchPorts<T> {
  enabled: boolean;
  debounceMs: number;
  emptyPartial: { partialWarning?: string };
  run: (query: string, onPartial: (partial: T[]) => void) => Promise<T[]>;
  resetExtra: () => void;
}

function asError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

export function useCatalogSearch<T>(query: string, ports: CatalogSearchPorts<T>): CatalogSearchResult<T> {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [partialWarning, setPartialWarning] = useState<string | undefined>();
  const latestRequestIdRef = useRef(0);
  const lastFetchedQueryRef = useRef("");
  const trimmed = query.trim();
  const shouldRunSearch = ports.enabled && trimmed.length >= 2;
  // callers pass a fresh emptyPartial literal on every render, so only the
  // warning string itself may feed the request/effect dependencies
  const emptyPartialWarning = ports.emptyPartial.partialWarning;
  const runRef = useRef(ports.run);
  runRef.current = ports.run;
  const resetRef = useRef(ports.resetExtra);
  resetRef.current = ports.resetExtra;

  const runRequest = useCallback(async (requestId: number, q: string) => {
    setLoading(true);
    try {
      const result = await runRef.current(q, (partial) => {
        if (requestId !== latestRequestIdRef.current) return;
        setItems(partial);
        setError(null);
        setHasLoaded(true);
      });
      if (requestId !== latestRequestIdRef.current) return;
      setItems(result);
      setError(null);
      setPartialWarning(emptyPartialWarning);
      lastFetchedQueryRef.current = q;
      setHasLoaded(true);
    } catch (err) {
      if (requestId !== latestRequestIdRef.current) return;
      setItems([]);
      setError(asError(err));
      setPartialWarning(emptyPartialWarning);
      setHasLoaded(true);
    } finally {
      if (requestId === latestRequestIdRef.current) setLoading(false);
    }
  }, [emptyPartialWarning]);

  useEffect(() => {
    if (trimmed.length < 2) {
      latestRequestIdRef.current += 1;
      setItems([]);
      setHasLoaded(false);
      setLoading(false);
      setError(null);
      setPartialWarning(emptyPartialWarning);
      lastFetchedQueryRef.current = "";
      resetRef.current();
      return;
    }
    if (!ports.enabled) return;
    if (lastFetchedQueryRef.current === trimmed && items.length > 0) {
      setLoading(false);
      setHasLoaded(true);
      return;
    }
    setLoading(true);
    const requestId = ++latestRequestIdRef.current;
    const timer = setTimeout(() => {
      if (lastFetchedQueryRef.current === trimmed && items.length > 0) {
        setLoading(false);
        setHasLoaded(true);
        return;
      }
      void runRequest(requestId, trimmed);
    }, ports.debounceMs);
    return () => clearTimeout(timer);
  }, [emptyPartialWarning, items.length, ports.debounceMs, ports.enabled, runRequest, trimmed]);

  const runNow = useCallback(() => {
    if (!shouldRunSearch) return;
    const requestId = ++latestRequestIdRef.current;
    void runRequest(requestId, trimmed);
  }, [runRequest, shouldRunSearch, trimmed]);

  return { items, loading, hasLoaded, error, partialWarning, runNow };
}
