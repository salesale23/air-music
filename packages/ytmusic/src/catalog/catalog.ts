import type {
  AlbumDetails,
  ArtistDetails,
  CatalogPlaylistDetails,
  RadioResponse,
  SearchResult,
  SearchType,
  Track,
  TrackDetails,
} from "../types";
import { InnertubeError, type InnertubeRequest } from "../client";
import {
  getArtistDiscographyBrowses,
  getArtistTopSongsBrowse,
  mapDiscographyAlbums,
  mapDiscographySingles,
  mapInnertubeArtistDetails,
} from "../mappers/artist";
import { mapInnertubeBrowseTracks } from "../mappers/collection";
import {
  getQueueDataItems,
  getQueueItems,
  getTrackItem,
  mapInnertubeRadioTrack,
  mapInnertubeTrackDetails,
} from "../mappers/queue";
import { channelIdOfArtist, fetchChannelUploads } from "./channelUploads";
import { getAlbum, getPlaylist, type AccountPlaylistReader } from "./collections";
import { searchCatalog } from "./search";

export interface RadioOptions {
  k?: number;
  signal?: AbortSignal;
}

export interface YouTubeMusicOptions {
  request: InnertubeRequest;
  accountPlaylist?: AccountPlaylistReader;
}

export interface YouTubeMusic {
  search(query: string, type?: SearchType, signal?: AbortSignal): Promise<SearchResult[]>;
  getArtist(artistId: string, signal?: AbortSignal): Promise<ArtistDetails>;
  getArtistImage(artistId: string, signal?: AbortSignal): Promise<string | undefined>;
  getAlbum(albumId: string, signal?: AbortSignal): Promise<AlbumDetails>;
  getPlaylist(playlistId: string, signal?: AbortSignal): Promise<CatalogPlaylistDetails>;
  getTrack(trackId: string, signal?: AbortSignal): Promise<TrackDetails>;
  getTracks(trackIds: string[], signal?: AbortSignal): Promise<Track[]>;
  getRadio(trackId: string, options?: RadioOptions): Promise<RadioResponse>;
}

const DEFAULT_RADIO_COUNT = 25;
const QUEUE_BATCH_SIZE = 50;

function missing(entity: string): InnertubeError {
  return new InnertubeError(`${entity} was not found.`, 404);
}

export function createYouTubeMusic(options: YouTubeMusicOptions): YouTubeMusic {
  const { request, accountPlaylist } = options;
  const browse = (browseId: string, params?: string, signal?: AbortSignal) =>
    request("browse", { browseId, ...(params ? { params } : {}) }, { signal });
  const next = (body: Record<string, unknown>, signal?: AbortSignal) =>
    request("next", body, { signal });

  async function trackDetails(trackId: string, signal?: AbortSignal): Promise<TrackDetails> {
    const fromNext = await next({ videoId: trackId }, signal)
      .then((body) => mapInnertubeTrackDetails(getTrackItem(body, trackId)))
      .catch(() => null);
    if (fromNext) return fromNext;
    const searched = await searchCatalog(request, trackId, "track", signal).catch(() => []);
    const match = searched.find((item) => item.id === trackId);
    if (match?.type === "track") {
      const { type: _type, ...rest } = match;
      return rest;
    }
    throw missing("Track");
  }

  async function tracksById(trackIds: string[], signal?: AbortSignal): Promise<Track[]> {
    const ids = [...new Set(trackIds)];
    const batches: string[][] = [];
    for (let start = 0; start < ids.length; start += QUEUE_BATCH_SIZE) {
      batches.push(ids.slice(start, start + QUEUE_BATCH_SIZE));
    }
    const answers = await Promise.all(
      batches.map((videoIds) =>
        request("music/get_queue", { videoIds }, { signal })
          .then(getQueueDataItems)
          .catch(() => []),
      ),
    );
    const tracks: Track[] = [];
    for (const raw of answers.flat()) {
      const track = mapInnertubeRadioTrack(raw);
      if (track) tracks.push(track);
    }
    return tracks;
  }

  async function radioFor(trackId: string, radio: RadioOptions = {}): Promise<RadioResponse> {
    let queue = getQueueItems(
      await next({ videoId: trackId, playlistId: `RDAMVM${trackId}` }, radio.signal),
    );
    if (queue.length === 0) {
      queue = getQueueItems(await next({ videoId: trackId }, radio.signal));
    }
    const limit = radio.k ?? DEFAULT_RADIO_COUNT;
    const items: Track[] = [];
    for (const raw of queue) {
      const track = mapInnertubeRadioTrack(raw);
      if (track) items.push(track);
      if (items.length >= limit) break;
    }
    return { items };
  }

  async function discographyFrom(body: unknown, signal?: AbortSignal): Promise<Partial<Pick<ArtistDetails, "albums" | "singles">>> {
    const pages = getArtistDiscographyBrowses(body);
    const [albums, singles] = await Promise.all([
      pages.albums
        ? browse(pages.albums.browseId, pages.albums.params, signal).then(mapDiscographyAlbums).catch(() => [])
        : [],
      pages.singles
        ? browse(pages.singles.browseId, pages.singles.params, signal).then(mapDiscographySingles).catch(() => [])
        : [],
    ]);
    return {
      ...(albums.length > 0 ? { albums } : {}),
      ...(singles.length > 0 ? { singles } : {}),
    };
  }

  async function artistDetails(artistId: string, signal?: AbortSignal): Promise<ArtistDetails> {
    const body = await browse(artistId, undefined, signal);
    const page = mapInnertubeArtistDetails(artistId, body);
    if (!page) throw missing("Artist");
    const artistRef = { id: page.id, name: page.name };
    const topSongs = getArtistTopSongsBrowse(body);
    const [allTracks, discography] = await Promise.all([
      topSongs
        ? browse(topSongs.browseId, topSongs.params, signal)
            .then((tracksBody) => mapInnertubeBrowseTracks(tracksBody, [artistRef]))
            .catch(() => [])
        : [],
      discographyFrom(body, signal),
    ]);
    const artist = { ...page, ...discography };
    if (allTracks.length > 0) return { ...artist, tracks: allTracks };
    if (artist.tracks.length > 0) return artist;
    const channelId = channelIdOfArtist(artistId, body);
    if (!channelId) return artist;
    const uploads = await fetchChannelUploads(request, channelId, artistRef, signal).catch(() => []);
    return uploads.length > 0 ? { ...artist, tracks: uploads } : artist;
  }

  return {
    search: (query, type = "all", signal) => searchCatalog(request, query, type, signal),
    getArtist: artistDetails,
    getArtistImage: async (artistId, signal) =>
      mapInnertubeArtistDetails(artistId, await browse(artistId, undefined, signal))?.cover?.url,
    getAlbum: (albumId, signal) => getAlbum(request, albumId, signal),
    getPlaylist: (playlistId, signal) => getPlaylist(request, playlistId, signal, accountPlaylist),
    getTrack: trackDetails,
    getTracks: tracksById,
    getRadio: radioFor,
  };
}