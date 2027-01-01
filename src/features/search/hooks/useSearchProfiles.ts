import { useCallback } from "react";
import { api, type PublicProfileSearchItem } from "@/shared/api";
import { useCatalogSearch, type CatalogSearchOptions } from "./useCatalogSearch";

export type UseSearchProfilesOptions = CatalogSearchOptions;

export interface UseSearchProfilesResult {
  profiles: PublicProfileSearchItem[];
  loading: boolean;
  hasLoaded: boolean;
  error: Error | null;
  runNow: () => void;
}

export function useSearchProfiles(query: string, options: CatalogSearchOptions = {}): UseSearchProfilesResult {
  const { enabled = true, limit = 20, debounceMs = 250 } = options;
  const run = useCallback(async (q: string) => {
    const res = await api.searchProfiles(q, limit);
    return res.items ?? [];
  }, [limit]);
  const result = useCatalogSearch<PublicProfileSearchItem>(query, { enabled, debounceMs, emptyPartial: {}, run, resetExtra: () => undefined });
  return { profiles: result.items, loading: result.loading, hasLoaded: result.hasLoaded, error: result.error, runNow: result.runNow };
}
