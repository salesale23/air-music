import { innertubeCatalog, searchCatalog } from "@/shared/youtube";
import {
  isSoundCloudCatalogId,
  isSoundCloudUrl,
  resolveSoundCloudUrl,
  soundcloudCatalog,
} from "@/shared/media/soundcloud";
import {
  searchCatalogStreamed,
  type SearchPartialCallback,
} from "./catalogSearch";
import {
  isLocalStarterTrackId,
  localStarterAlbums,
  localStarterArtists,
  localStarterTrackById,
  toContractLocalTrack,
  toCatalogLocalTrack,
  LOCAL_TRACKS,
  LOCAL_LIBRARY_PLAYLIST_ID,
  LOCAL_LIBRARY_TITLE,
  type LocalTrackDef,
} from "@/shared/data/local-tracks";
import {
  isSameRecording,
  recordingProfile,
} from "@/shared/media/matching/sameRecording";
import type {
  SearchResult,
  AlbumDetails,
  ArtistDetails,
  CatalogPlaylistDetails,
  RadioResponse,
  SearchResponse,
  SearchType,
  Track,
  TrackDetails,
} from "@/shared/contracts";

type TrackResult = Extract<SearchResult, { type: "track" }>;

const LOCAL_RADIO_DEFAULT_K = 19;

function localCover(url: string) {
  return { url, width: 400, height: 400 };
}

function localLibraryCover() {
  const first = LOCAL_TRACKS[0];
  return first ? localCover(first.coverArtUrl) : undefined;
}

/** soundcloud ids (`sc:`, `sc_user_`, `sc_playlist_`) go to soundcloud, everything else to youtube music */
function catalogFor(id: string) {
  return isSoundCloudCatalogId(id) ? soundcloudCatalog : innertubeCatalog;
}

export function withoutRepeatedRecordings(
  items: SearchResult[],
): SearchResult[] {
  const kept: TrackResult[] = [];
  const result: SearchResult[] = [];
  for (const item of items) {
    if (item.type === "track") {
      const profile = recordingProfile(item);
      if (kept.some((track) => isSameRecording(profile, track))) continue;
      kept.push(item);
    }
    result.push(item);
  }
  return result;
}

/** the catalog lives only on the client: youtube music (@air/ytmusic) and soundcloud
 * (@air/soundcloud) from the user's own connection; the api reads nothing but liked, added
 * and played tracks by id. */
function primarySearch(
  query: string,
  type: SearchType,
  signal: AbortSignal,
): Promise<SearchResponse> {
  return innertubeCatalog
    .search(query, type, signal)
    .then((items) => ({ items: withoutRepeatedRecordings(items) }))
    .catch(async (error: unknown) => {
      // the deadline aborted us: do not start the direct retry behind its back
      if (signal.aborted) throw error;
      const direct = await searchCatalog(query, type, signal);
      if (!direct.length) throw error;
      return { items: withoutRepeatedRecordings(direct) };
    });
}

function localLibraryPlaylist(): CatalogPlaylistDetails {
  return {
    type: "playlist",
    id: LOCAL_LIBRARY_PLAYLIST_ID,
    title: LOCAL_LIBRARY_TITLE,
    author: "Air",
    cover: localLibraryCover(),
    trackCount: LOCAL_TRACKS.length,
    tracks: LOCAL_TRACKS.map((t) => toCatalogLocalTrack(t)),
  };
}

function localArtistAlbums(tracks: LocalTrackDef[]) {
  const stats = new Map<string, { track: LocalTrackDef; count: number }>();
  for (const track of tracks) {
    const seen = stats.get(track.album);
    if (seen) {
      seen.track = track;
      seen.count += 1;
    } else {
      stats.set(track.album, { track, count: 1 });
    }
  }
  return [...stats.values()].map(({ track, count }) => ({
    id: "air-local:album:" + track.album,
    title: track.album,
    cover: localCover(track.coverArtUrl),
    trackCount: count,
  }));
}

function localTrackIds(ids: string[]): Track[] {
  const found: Track[] = [];
  for (const id of ids) {
    const local = localStarterTrackById(id);
    if (local) found.push(toCatalogLocalTrack(local));
  }
  return found;
}

function loadSoundCloudTracks(ids: string[]): Promise<Track[]> {
  const scIds = ids.filter(isSoundCloudCatalogId);
  if (scIds.length === 0) return Promise.resolve([]);
  return soundcloudCatalog.getTracks(scIds).catch(() => []);
}

function loadYouTubeTracks(ids: string[]): Promise<Track[]> {
  const ytIds = ids.filter(
    (id) => !isSoundCloudCatalogId(id) && !isLocalStarterTrackId(id),
  );
  if (ytIds.length === 0) return Promise.resolve([]);
  return innertubeCatalog.getTracks(ytIds).catch(() => []);
}

export const clientCatalog = {
  async search(
    query: string,
    type: SearchType,
    onPartial?: SearchPartialCallback,
  ): Promise<SearchResponse> {
    if (isSoundCloudUrl(query)) {
      return { items: await resolveSoundCloudUrl(query, type).catch(() => []) };
    }
    return searchCatalogStreamed(
      query,
      type,
      (signal) => primarySearch(query, type, signal),
      onPartial,
    );
  },

  getTrack(id: string, signal?: AbortSignal): Promise<TrackDetails> {
    if (isLocalStarterTrackId(id)) {
      const local = localStarterTrackById(id);
      if (local) return Promise.resolve(toContractLocalTrack(local));
    }
    return catalogFor(id).getTrack(id, signal);
  },

  /**
   * Many tracks by id, read in batches from where each lives (soundcloud `/tracks?ids=`, youtube
   * music `music/get_queue`, 50 per request). Keyed by id; a track neither answers for is missing.
   */
  async getTracks(ids: string[]): Promise<Map<string, Track>> {
    const fromLocal = localTrackIds(ids);
    const [fromSoundCloud, fromYouTube] = await Promise.all([
      loadSoundCloudTracks(ids),
      loadYouTubeTracks(ids),
    ]);
    const merged = new Map<string, Track>();
    for (const track of [...fromLocal, ...fromSoundCloud, ...fromYouTube]) {
      merged.set(track.id, track);
    }
    return merged;
  },

  getRadio(id: string, k: number | undefined): Promise<RadioResponse> {
    if (isLocalStarterTrackId(id)) {
      const pool = LOCAL_TRACKS.filter((t) => t.id !== id).map((t) =>
        toContractLocalTrack(t),
      );
      return Promise.resolve({
        items: pool.slice(0, k ?? LOCAL_RADIO_DEFAULT_K),
      });
    }
    return isSoundCloudCatalogId(id)
      ? soundcloudCatalog.getRadio(id, k)
      : innertubeCatalog.getRadio(id, { k });
  },

  getAlbum(id: string): Promise<AlbumDetails> {
    const localAlbum = localStarterAlbums().find((a) => a.id === id);
    if (!localAlbum) return catalogFor(id).getAlbum(id);
    return Promise.resolve({
      type: "album",
      id: localAlbum.id,
      title: localAlbum.title,
      artists: [{ id: null, name: localAlbum.artist }],
      cover: localCover(localAlbum.coverArtUrl),
      trackCount: localAlbum.tracks.length,
      tracks: localAlbum.tracks.map((t) => toCatalogLocalTrack(t)),
    });
  },

  async getArtistImage(id: string): Promise<string | undefined> {
    const localArtist = localStarterArtists().find((a) => a.id === id);
    if (localArtist) return localArtist.coverArtUrl;
    try {
      return await catalogFor(id).getArtistImage(id);
    } catch {
      return undefined;
    }
  },

  getArtist(id: string): Promise<ArtistDetails> {
    const localArtist = localStarterArtists().find((a) => a.id === id);
    if (!localArtist) return catalogFor(id).getArtist(id);
    return Promise.resolve({
      type: "artist",
      id: localArtist.id,
      name: localArtist.name,
      cover: localCover(localArtist.coverArtUrl),
      verified: false,
      tracks: localArtist.tracks.map((t) => toCatalogLocalTrack(t)),
      albums: localArtistAlbums(localArtist.tracks),
      singles: [],
    });
  },

  getPlaylist(id: string): Promise<CatalogPlaylistDetails> {
    if (id === LOCAL_LIBRARY_PLAYLIST_ID) {
      return Promise.resolve(localLibraryPlaylist());
    }
    return catalogFor(id).getPlaylist(id);
  },
};
