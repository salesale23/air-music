import { useCallback } from "react";
import { api, type ApiAlbum } from "@/shared/api";
import { useCatalogSearch, type CatalogSearchOptions } from "./useCatalogSearch";

export type UseSearchAlbumsOptions = CatalogSearchOptions;

export interface UseSearchAlbumsResult {
  albums: ApiAlbum[];
  loading: boolean;
  hasLoaded: boolean;
  error: Error | null;
  partialWarning?: string;
  runNow: () => void;
}

const albumItems = (items: readonly unknown[]): ApiAlbum[] =>
  items.filter((it): it is ApiAlbum => (it as { type?: string })?.type === "album");

export function useSearchAlbums(query: string, options: CatalogSearchOptions = {}): UseSearchAlbumsResult {
  const { enabled = true, debounceMs = 250 } = options;
  const run = useCallback(async (q: string) => {
    const res = await api.search(q, "album");
    return albumItems(res.items);
  }, []);
  const result = useCatalogSearch<ApiAlbum>(query, { enabled, debounceMs, emptyPartial: {}, run, resetExtra: () => undefined });
  return { albums: result.items, loading: result.loading, hasLoaded: result.hasLoaded, error: result.error, partialWarning: result.partialWarning, runNow: result.runNow };
}
