import { create } from "zustand";
import { audioCache, airDb } from "@/shared/storage";
import type { Track } from "@/shared/types";
import { formatArtists } from "@/shared/api/track";

export const CACHED_VISIBLE_ONLINE_KEY = "air_cached_songs_online";

// stored flag values for the show-cached-songs-while-online preference
const FLAG_OFF = "0";
const FLAG_ON = "1";
const EMPTY_COVER_URL = "";

function readOnlineVisibility(): boolean {
  try {
    return localStorage.getItem(CACHED_VISIBLE_ONLINE_KEY) !== FLAG_OFF;
  } catch {
    return true;
  }
}

export interface CachedTrack {
  track: Track;
  bytes: number;
  lastPlayedAt: number;
}

interface CachedTracksState {
  items: CachedTrack[];
  loaded: boolean;
  loading: boolean;
  visibleOnline: boolean;
  setVisibleOnline: (visible: boolean) => void;
  load: () => Promise<void>;
  remove: (trackId: string) => Promise<void>;
}

type AudioEntry = Awaited<ReturnType<typeof airDb.listAudioEntries>>[number];
type StoredTrack = NonNullable<Awaited<ReturnType<typeof airDb.getTrack>>>;

function buildCachedTrack(stored: StoredTrack, entry: AudioEntry): CachedTrack {
  return {
    track: {
      id: stored.id,
      title: stored.title,
      artists: formatArtists(stored.artists as never),
      artistId: stored.artistId,
      artistList: stored.artistList,
      coverUrl: stored.coverUrl ?? EMPTY_COVER_URL,
      durationMs: stored.durationMs,
      playCount: 0,
      album:
        stored.albumId && stored.albumTitle
          ? { id: stored.albumId, title: stored.albumTitle }
          : undefined,
    },
    bytes: entry.byteSize,
    lastPlayedAt: entry.lastPlayedAt ?? entry.savedAt,
  };
}

async function readCachedLibrary(): Promise<CachedTrack[]> {
  const audioEntries = await airDb.listAudioEntries();
  const collected = await Promise.all(
    audioEntries.map(async (audioEntry): Promise<CachedTrack | null> => {
      const stored = await airDb.getTrack(audioEntry.trackId);
      if (!stored) return null;
      return buildCachedTrack(stored, audioEntry);
    }),
  );
  // keep tracks whose artists carry no id (common for youtube uploads); they
  // were once dropped here, which made each visit wipe part of the cache
  return collected
    .filter((item): item is CachedTrack => item !== null)
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt);
}

// follow cache changes after the first read, so a song cached while pages stay
// mounted appears in the list without a reload
let cacheWatcherAttached = false;
let reloadPending = false;

function attachCacheWatcher(): void {
  if (cacheWatcherAttached) return;
  cacheWatcherAttached = true;
  audioCache.subscribeCachedIds(() => {
    void useCachedTracksStore.getState().load();
  });
}

export const useCachedTracksStore = create<CachedTracksState>(
  (setState, getState) => ({
    items: [],
    loaded: false,
    loading: false,
    visibleOnline: readOnlineVisibility(),
    setVisibleOnline: (isVisible) => {
      try {
        localStorage.setItem(
          CACHED_VISIBLE_ONLINE_KEY,
          isVisible ? FLAG_ON : FLAG_OFF,
        );
      } catch {}
      setState({ visibleOnline: isVisible });
    },
    load: async () => {
      attachCacheWatcher();
      if (getState().loading) {
        reloadPending = true;
        return;
      }
      setState({ loading: true });
      try {
        setState({ items: await readCachedLibrary(), loaded: true });
      } finally {
        setState({ loading: false });
        if (reloadPending) {
          reloadPending = false;
          void getState().load();
        }
      }
    },
    remove: async (trackId) => {
      setState({
        items: getState().items.filter((item) => item.track.id !== trackId),
      });
      await audioCache.deleteAudio(trackId);
    },
  }),
);
