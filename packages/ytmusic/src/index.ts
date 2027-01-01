/**
 * @air/ytmusic — YouTube Music catalog access through InnerTube's WEB_REMIX web
 * client: search, artists, albums, playlists, tracks and radio, with play counts
 * where the rows carry them. There is no playback or sign-in in this package;
 * the app supplies those through `createInnertubeRequest` and
 * `createYouTubeMusic`. The README covers what to check when YouTube changes.
 */

// shared result shapes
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
  TrackAudioVariant,
  TrackDetails,
} from "./types";

// InnerTube client and visitor data
export {
  createInnertubeRequest,
  InnertubeError,
  userContext,
  WEB_PROFILE,
  WEB_REMIX_PROFILE,
} from "./client";
export type {
  InnertubeClientOptions,
  InnertubeProfile,
  InnertubeRequest,
  InnertubeRequestOptions,
} from "./client";

export { createVisitorDataStore, parseVisitorData } from "./visitorData";
export type { VisitorDataStore, VisitorDataStoreOptions } from "./visitorData";

// catalog reads
export { createYouTubeMusic } from "./catalog/catalog";
export type {
  RadioOptions,
  YouTubeMusic,
  YouTubeMusicOptions,
} from "./catalog/catalog";

export { isAlbumPlaylistId } from "./catalog/collections";
export type { AccountPlaylistReader } from "./catalog/collections";

export { searchCatalog, searchRaw } from "./catalog/search";
export type { InnertubeSearchFilter } from "./catalog/search";

export {
  getQueryTokens,
  isJunkVideo,
  matchesQueryWell,
  normalizeSearchText,
} from "./catalog/ranking";
export {
  extractInnertubeContinuationToken,
  fetchInnertubeContinuation,
} from "./catalog/continuation";

// parsers for InnerTube answers the app reads itself (account pages, tv browse, imports)
export { getRuns, getText, runsToAlbum, runsToArtists } from "./mappers/text";
export {
  coverFromThumbnail,
  toSquareArtworkUrl,
  videoThumbnailCover,
} from "./mappers/thumbnail";
export {
  hasExplicitBadge,
  mapInnertubeTrack,
  parseDurationMs,
} from "./mappers/track";
export { getSearchItems, mapSearchResponse } from "./mappers/search";
export {
  mapInnertubeAlbumDetails,
  mapInnertubeBrowseTracks,
  mapInnertubePlaylistDetails,
} from "./mappers/collection";
export { parsePlayCount, playsFromRuns } from "./mappers/plays";
export {
  isVerifiedArtist,
  parseMonthlyListenersCount,
} from "./mappers/monthlyListeners";
