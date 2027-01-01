/**
 * @air/soundcloud — a SoundCloud client over the public api-v2 using the web player's
 * client id: search, tracks (with `playback_count` as `plays`), artists, sets,
 * related-track radio, soundcloud.com links and playable streams.
 */

import { createSoundCloudApi, type SoundCloudApi, type SoundCloudApiOptions } from "./api";
import { createSoundCloudCatalog } from "./catalog";
import { resolveSoundCloudUrl } from "./resolveUrl";
import { searchSoundCloudTracks, type SoundCloudSearchHit } from "./search";
import { resolveSoundCloudStream, type HlsDownloader, type ResolvedSoundCloudStream } from "./stream";
import { hydrateSoundCloudStubs } from "./stubs";
import type { JsonRecord } from "@air/shared/json";
import type {
  AlbumDetails,
  ArtistDetails,
  CatalogPlaylistDetails,
  RadioResponse,
  SearchResult,
  SearchType,
  Track,
  TrackDetails,
} from "./types";

export type {
  AlbumDetails,
  ArtistAlbum,
  ArtistDetails,
  ArtistRelease,
  CatalogPlaylistDetails,
  Cover,
  RadioResponse,
  SearchResult,
  SearchType,
  Track,
  TrackArtist,
  TrackDetails,
} from "./types";
export { SOUNDCLOUD_API, type SoundCloudApi, type SoundCloudApiOptions, type SoundCloudRequestOptions } from "./api";
export type { ClientIdStore, FetchLike } from "./clientId";
export { SoundCloudCatalogError } from "./request";
export type { SoundCloudSearchHit, SoundCloudSearchTrack } from "./search";
export type {
  HlsDownloader,
  ResolvedSoundCloudStream,
  SoundCloudBufferedStream,
  SoundCloudStreamOptions,
  SoundCloudUrlStream,
} from "./stream";
export {
  SoundCloudUnavailableError,
  playableTranscodings,
  transcodingFormat,
  type SoundCloudCodec,
  type SoundCloudUnavailableReason,
} from "./transcodings";
export { parseSoundCloudTrack, toSoundCloudTrackId, type SoundCloudTrackInfo, type SoundCloudTranscoding } from "./track";
export {
  isSoundCloudCatalogId,
  parseSoundCloudPlaylistId,
  parseSoundCloudUserId,
  soundCloudPlaylistId,
  soundCloudTrackId,
  soundCloudUserId,
} from "./ids";
export { isSoundCloudUrl } from "./resolveUrl";
export { mapSoundCloudCatalogTrack, mapSoundCloudTracks, soundCloudCover } from "./mappers";
export { signedUrlExpiry } from "./signedUrlExpiry";

export interface SoundCloudOptions extends SoundCloudApiOptions {
  downloadHls?: HlsDownloader;
}

export interface SoundCloud {
  api: SoundCloudApi;
  search(query: string, signal?: AbortSignal): Promise<SoundCloudSearchHit[]>;
  resolveUrl(url: string, type?: SearchType, signal?: AbortSignal): Promise<SearchResult[]>;
  getTrack(trackId: string, signal?: AbortSignal): Promise<TrackDetails>;
  getTracks(trackIds: string[], signal?: AbortSignal): Promise<Track[]>;
  getArtist(artistId: string, signal?: AbortSignal): Promise<ArtistDetails>;
  getArtistImage(artistId: string, signal?: AbortSignal): Promise<string | undefined>;
  getAlbum(albumId: string, signal?: AbortSignal): Promise<AlbumDetails>;
  getPlaylist(playlistId: string, signal?: AbortSignal): Promise<CatalogPlaylistDetails>;
  getRadio(trackId: string, k?: number, signal?: AbortSignal): Promise<RadioResponse>;
  hydrateStubs(rawTracks: JsonRecord[], signal?: AbortSignal): Promise<JsonRecord[]>;
  resolveStream(trackId: string, options?: { signal?: AbortSignal }): Promise<ResolvedSoundCloudStream>;
}

/** One client per app keeps one client id for every request. */
export function createSoundCloud(options: SoundCloudOptions = {}): SoundCloud {
  const api = createSoundCloudApi(options);
  const catalog = createSoundCloudCatalog(api);
  return {
    api,
    ...catalog,
    search: (query, signal) => searchSoundCloudTracks(api, query, signal),
    resolveUrl: (url, type = "all", signal) => resolveSoundCloudUrl(api, url, type, signal),
    hydrateStubs: (rawTracks, signal) => hydrateSoundCloudStubs(api, rawTracks, signal),
    resolveStream: (trackId, streamOptions = {}) =>
      resolveSoundCloudStream(api, trackId, { ...streamOptions, downloadHls: options.downloadHls }),
  };
}