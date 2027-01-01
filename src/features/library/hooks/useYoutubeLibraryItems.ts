import { useEffect, useMemo, useState } from "react";
import {
  fetchYoutubeAccountPlaylists,
  getYoutubeSessionKey,
  isAlbumPlaylistId,
  onYoutubeAuthChanged,
  useYoutubePreferences,
  type YoutubeAccountPlaylist,
} from "@/shared/youtube";
import type { LibraryItemViewModel } from "../types";

interface LoadedPlaylists {
  session: string;
  playlists: YoutubeAccountPlaylist[];
}

// Fixed origin used to give playlists a stable, descending addedAt date.
const YOUTUBE_ORDER_ORIGIN = Date.UTC(2000, 0, 1);
const KIND_ALBUM = "album";
const KIND_PLAYLIST = "playlist";
const SOURCE_YOUTUBE = "youtube";
const FALLBACK_SUBTITLE = "YouTube Music";
const EMPTY_IMAGE = "";

let cachedPlaylists: LoadedPlaylists | null = null;

const currentSession = getYoutubeSessionKey;

function toLibraryItem(
  playlist: YoutubeAccountPlaylist,
  index: number,
): LibraryItemViewModel {
  const kind = isAlbumPlaylistId(playlist.id) ? KIND_ALBUM : KIND_PLAYLIST;
  const id = encodeURIComponent(playlist.id);
  return {
    id: playlist.id,
    title: playlist.title,
    subtitle: playlist.subtitle ?? FALLBACK_SUBTITLE,
    imageUrl: playlist.thumbnailUrl ?? EMPTY_IMAGE,
    kind,
    href: `/collection?type=${kind}&id=${id}`,
    addedAt: new Date(YOUTUBE_ORDER_ORIGIN - index).toISOString(),
    isOwned: false,
    source: SOURCE_YOUTUBE,
  };
}

export function useYoutubeLibraryItems(): LibraryItemViewModel[] {
  const syncLibrary = useYoutubePreferences((state) => state.syncLibrary);
  const [session, setSession] = useState(currentSession);
  const [loaded, setLoaded] = useState<LoadedPlaylists | null>(cachedPlaylists);

  useEffect(
    () =>
      onYoutubeAuthChanged(() => {
        if (
          cachedPlaylists !== null &&
          cachedPlaylists.session !== currentSession()
        ) {
          cachedPlaylists = null;
        }
        setSession(currentSession());
      }),
    [],
  );

  useEffect(() => {
    if (!session || !syncLibrary || cachedPlaylists?.session === session) {
      return;
    }
    const controller = new AbortController();
    fetchYoutubeAccountPlaylists(controller.signal)
      .then((playlists) => {
        if (controller.signal.aborted) return;
        const next: LoadedPlaylists = { session, playlists };
        cachedPlaylists = next;
        setLoaded(next);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [session, syncLibrary]);

  return useMemo(() => {
    const usable =
      syncLibrary && session && loaded?.session === session ? loaded : null;
    return usable ? usable.playlists.map(toLibraryItem) : [];
  }, [loaded, session, syncLibrary]);
}
