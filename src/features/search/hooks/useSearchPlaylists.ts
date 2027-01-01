import { useCallback } from "react";
import { api, type ApiPlaylist } from "@/shared/api";
import type { AirPlaylistSearchResultItem } from "./useSearchAll";
import { useCatalogSearch, type CatalogSearchOptions } from "./useCatalogSearch";

export type MixedPlaylistSearchItem = ApiPlaylist | AirPlaylistSearchResultItem;

export type UseSearchPlaylistsOptions = CatalogSearchOptions;

export interface UseSearchPlaylistsResult {
  playlists: MixedPlaylistSearchItem[];
  loading: boolean;
  hasLoaded: boolean;
  error: Error | null;
  partialWarning?: string;
  runNow: () => void;
}

function mixPlaylists(ytPlaylists: ApiPlaylist[], airPlaylists: AirPlaylistSearchResultItem[]): MixedPlaylistSearchItem[] {
  if (airPlaylists.length === 0) return ytPlaylists;
  if (ytPlaylists.length === 0) return airPlaylists;
  const out: MixedPlaylistSearchItem[] = [];
  const max = Math.max(ytPlaylists.length, airPlaylists.length);
  for (let i = 0; i < max; i += 1) {
    if (i < airPlaylists.length) out.push(airPlaylists[i]);
    if (i < ytPlaylists.length) out.push(ytPlaylists[i]);
  }
  return out;
}

export function useSearchPlaylists(query: string, options: CatalogSearchOptions = {}): UseSearchPlaylistsResult {
  const { enabled = true, debounceMs = 250 } = options;
  const run = useCallback(async (q: string) => {
    const [ytRes] = await Promise.allSettled([api.search(q, "playlist")]);
    const ytPlaylists: ApiPlaylist[] = ytRes.status === "fulfilled" ? ytRes.value.items.filter((it): it is ApiPlaylist => (it as { type?: string }).type === "playlist") : [];
    if (ytRes.status === "rejected") throw ytRes.reason;
    return mixPlaylists(ytPlaylists, []);
  }, []);
  const result = useCatalogSearch<MixedPlaylistSearchItem>(query, { enabled, debounceMs, emptyPartial: {}, run, resetExtra: () => undefined });
  return { playlists: result.items, loading: result.loading, hasLoaded: result.hasLoaded, error: result.error, partialWarning: result.partialWarning, runNow: result.runNow };
}
