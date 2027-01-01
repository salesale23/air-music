import { useCallback } from "react";
import { api, type ApiArtist } from "@/shared/api";
import { useCatalogSearch, type CatalogSearchOptions } from "./useCatalogSearch";

export type UseSearchArtistsOptions = CatalogSearchOptions;

export interface UseSearchArtistsResult {
  artists: ApiArtist[];
  loading: boolean;
  hasLoaded: boolean;
  error: Error | null;
  partialWarning?: string;
  runNow: () => void;
}

const artistItems = (items: readonly unknown[]): ApiArtist[] =>
  items.filter((it): it is ApiArtist => (it as { type?: string })?.type === "artist");

export function useSearchArtists(query: string, options: CatalogSearchOptions = {}): UseSearchArtistsResult {
  const { enabled = true, debounceMs = 250 } = options;
  const run = useCallback(async (q: string) => {
    const res = await api.search(q, "artist");
    return artistItems(res.items);
  }, []);
  const result = useCatalogSearch<ApiArtist>(query, { enabled, debounceMs, emptyPartial: {}, run, resetExtra: () => undefined });
  return { artists: result.items, loading: result.loading, hasLoaded: result.hasLoaded, error: result.error, partialWarning: result.partialWarning, runNow: result.runNow };
}
