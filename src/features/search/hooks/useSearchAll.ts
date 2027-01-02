import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  toClientTrack,
  type ApiSearchItem,
  type PublicPlaylistSearchItem,
  type PublicProfileSearchItem,
} from "@/shared/api";
import {
  scheduleAiChecks,
  useAiHiddenChecker,
  usePersonalizationStore,
} from "@/features/personalization";

export interface AirProfileSearchResultItem {
  type: "profile";
  id: string;
  username: string | null;
  displayName: string | null;
  title: string;
  coverUrl: string;
  bio: string | null;
}

export interface AirPlaylistSearchResultItem {
  type: "playlist";
  isAirPlaylist: true;
  id: string;
  title: string;
  coverUrl: string;
  totalTracks: number;
  durationMs: number;
  owner: string;
  ownerUsername: string | null;
}

export type MixedSearchAllItem =
  ApiSearchItem | AirProfileSearchResultItem | AirPlaylistSearchResultItem;

export interface UseSearchAllOptions {
  enabled: boolean;
  limit: number;
  debounceMs: number;
}

export interface UseSearchAllResult {
  items: MixedSearchAllItem[];
  loading: boolean;
  hasLoaded: boolean;
  partialWarning?: string;
  runNow: () => void;
}

function toProfileItem(
  profile: PublicProfileSearchItem,
): AirProfileSearchResultItem {
  const handle = profile.username ? `@${profile.username}` : "";
  return {
    type: "profile",
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName,
    title: profile.displayName || handle,
    coverUrl: profile.avatarUrl ?? "",
    bio: profile.bio,
  };
}

export function toAirPlaylistItem(
  entry: PublicPlaylistSearchItem,
): AirPlaylistSearchResultItem {
  const { owner, playlist } = entry;
  const ownerLabel =
    owner.displayName || (owner.username ? `@${owner.username}` : "");
  return {
    type: "playlist",
    isAirPlaylist: true,
    id: playlist.id,
    title: playlist.title,
    coverUrl: playlist.coverUrls[0] ?? "",
    totalTracks: playlist.trackCount,
    durationMs: playlist.durationMs,
    owner: ownerLabel,
    ownerUsername: owner.username,
  };
}

function interleaveResults(
  query: string,
  catalogItems: ApiSearchItem[],
  profiles: AirProfileSearchResultItem[],
  airPlaylists: AirPlaylistSearchResultItem[],
): MixedSearchAllItem[] {
  const trimmedQuery = query.trim();
  const needle = trimmedQuery.replace(/^@+/, "").toLowerCase();
  const typedHandle = trimmedQuery.startsWith("@");
  const exactUser = profiles.some(
    (profile) => profile.username?.toLowerCase() === needle,
  );

  // A typed @handle, or a username that matches one exactly, pushes profiles
  // to the front of the mixed list.
  if (typedHandle || exactUser) {
    const leadProfiles = profiles.slice(0, 3);
    const leadCatalog = catalogItems.slice(0, 4);
    const leadPlaylists = airPlaylists.slice(0, 2);
    return [
      ...leadProfiles,
      ...leadCatalog,
      ...leadPlaylists,
      ...catalogItems.slice(4),
      ...profiles.slice(3),
      ...airPlaylists.slice(2),
    ];
  }

  // Otherwise Air users and public playlists slot in after the top catalog hits.
  const topCatalog = catalogItems.slice(0, 3);
  const topProfiles = profiles.slice(0, 2);
  const topPlaylists = airPlaylists.slice(0, 2);
  return [
    ...topCatalog,
    ...topProfiles,
    ...topPlaylists,
    ...catalogItems.slice(3),
    ...profiles.slice(2),
    ...airPlaylists.slice(2),
  ];
}

export function useSearchAll(
  query: string,
  options: UseSearchAllOptions,
): UseSearchAllResult {
  const [results, setResults] = useState<MixedSearchAllItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [warning, setWarning] = useState<string | undefined>();

  const requestSeqRef = useRef(0);
  const fetchedQueryRef = useRef("");
  const trimmedQuery = query.trim();
  const canRun = options.enabled && trimmedQuery.length >= 2;

  const fetchAll = useCallback(async (requestId: number, q: string) => {
    const isStale = () => requestId !== requestSeqRef.current;
    setIsLoading(true);
    try {
      // Catalog rows stream in per source; profiles and playlists are merged
      // once each of their own requests settles.
      let streamedCatalog: ApiSearchItem[] | null = null;
      const showStreamedCatalog = (partial: ApiSearchItem[]) => {
        setResults((prev) => {
          const profiles = prev.filter(
            (item): item is AirProfileSearchResultItem =>
              item.type === "profile",
          );
          const playlists = prev.filter(
            (item): item is AirPlaylistSearchResultItem =>
              item.type === "playlist",
          );
          return interleaveResults(q, partial, profiles, playlists);
        });
        setLoaded(true);
      };
      const [catalogRes, profilesRes, playlistsRes] = await Promise.allSettled([
        api.search(q, "all", (partial) => {
          if (isStale()) return;
          streamedCatalog = partial as ApiSearchItem[];
          showStreamedCatalog([...partial] as ApiSearchItem[]);
        }),
        api.searchProfiles(q, 5),
        api.searchPublicPlaylists(q, 5),
      ]);
      if (isStale()) return;

      const catalogItems =
        catalogRes.status === "fulfilled"
          ? catalogRes.value.items
          : (streamedCatalog ?? []);
      const profiles =
        profilesRes.status === "fulfilled"
          ? (profilesRes.value.items ?? []).map(toProfileItem)
          : [];
      const airPlaylists =
        playlistsRes.status === "fulfilled"
          ? (playlistsRes.value.items ?? []).map(toAirPlaylistItem)
          : [];

      setResults(interleaveResults(q, catalogItems, profiles, airPlaylists));
      setWarning(undefined);
      fetchedQueryRef.current = q;
      setLoaded(true);
    } catch {
      if (isStale()) return;
      setResults([]);
      setWarning(undefined);
      setLoaded(true);
    } finally {
      if (!isStale()) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      requestSeqRef.current += 1;
      setResults([]);
      setLoaded(false);
      setIsLoading(false);
      setWarning(undefined);
      fetchedQueryRef.current = "";
      return;
    }

    if (!options.enabled) return;

    const hasFreshResults = () =>
      fetchedQueryRef.current === trimmedQuery && results.length > 0;

    if (hasFreshResults()) {
      setIsLoading(false);
      setLoaded(true);
      return;
    }

    setIsLoading(true);
    const requestId = ++requestSeqRef.current;
    const timer = setTimeout(() => {
      if (hasFreshResults()) {
        setIsLoading(false);
        setLoaded(true);
        return;
      }
      void fetchAll(requestId, trimmedQuery);
    }, options.debounceMs ?? 320);

    return () => {
      clearTimeout(timer);
    };
  }, [
    results.length,
    options.debounceMs,
    options.enabled,
    fetchAll,
    trimmedQuery,
  ]);

  // AI detection hides flagged songs, hand-marked songs and marked artists' songs here too.
  const isHiddenAi = useAiHiddenChecker();
  const visibleResults = useMemo(
    () =>
      results.filter((item) =>
        item.type === "track" ? !isHiddenAi(toClientTrack(item as never)) : true,
      ),
    [results, isHiddenAi],
  );

  const aiDetection = usePersonalizationStore((state) => state.aiDetection);
  useEffect(() => {
    const trackItems = results.filter((item) => item.type === "track");
    if (trackItems.length > 0) {
      scheduleAiChecks(trackItems.map((item) => toClientTrack(item as never)));
    }
  }, [results, aiDetection]);

  const runNow = useCallback(() => {
    if (!canRun) return;
    const requestId = ++requestSeqRef.current;
    void fetchAll(requestId, trimmedQuery);
  }, [fetchAll, canRun, trimmedQuery]);

  return {
    items: visibleResults,
    loading: isLoading,
    hasLoaded: loaded,
    partialWarning: warning,
    runNow,
  };
}
