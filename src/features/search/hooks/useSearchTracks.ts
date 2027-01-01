import { useCallback } from "react";
import { api, toClientTrack, type ApiTrack } from "@/shared/api";
import type { Track } from "@/shared/types";
import { useCatalogSearch, type CatalogSearchOptions } from "./useCatalogSearch";

export type UseSearchTracksOptions = CatalogSearchOptions;

export interface UseSearchTracksResult {
  tracks: Track[];
  loading: boolean;
  hasLoaded: boolean;
  error: Error | null;
  partialWarning?: string;
  runNow: () => void;
}

function clientTracks(items: readonly ApiTrack[]): Track[] {
  return (items as readonly { type?: string }[]).filter((it) => it.type === "track").map((it) => toClientTrack(it as ApiTrack));
}

export function useSearchTracks(query: string, options: CatalogSearchOptions = {}): UseSearchTracksResult {
  const { enabled = true, debounceMs = 250 } = options;
  const run = useCallback(async (q: string, onPartial: (items: Track[]) => void) => {
    const res = await api.search(q, "track", (partial) => onPartial(clientTracks(partial as ApiTrack[])));
    return clientTracks(res.items as ApiTrack[]);
  }, []);
  const result = useCatalogSearch<Track>(query, { enabled, debounceMs, emptyPartial: {}, run, resetExtra: () => undefined });
  return { tracks: result.items, loading: result.loading, hasLoaded: result.hasLoaded, error: result.error, partialWarning: result.partialWarning, runNow: result.runNow };
}
