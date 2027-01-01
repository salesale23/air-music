// Public surface of the YouTube / InnerTube layer. Each name is re-exported
// from the module that owns it; keeping the barrels grouped by concern makes
// the available API easy to scan.

// catalog search and radio
export { innertubeCatalog, searchCatalog, searchRaw } from "./catalog";
export type { RadioOptions, InnertubeSearchFilter } from "@air/ytmusic";

// audio stream resolution
export {
  resolveDirectAudioStream,
  toVideoId,
  STREAMS_REFUSED_MESSAGE,
} from "./innertube/innertubeAudio";
export type {
  ResolvedAudioStream,
  ResolveAudioOptions,
} from "./innertube/innertubeAudio";

// low-level InnerTube client
export {
  postInnertube,
  InnertubeError,
  USER_AGENT_HEADER_OVERRIDE,
} from "./innertube/innertubeClient";

// search matching helpers and thumbnails from the ytmusic package
export {
  getQueryTokens,
  isJunkVideo,
  matchesQueryWell,
  normalizeSearchText,
} from "@air/ytmusic";
export { videoThumbnailCover } from "@air/ytmusic";

// chunked audio download
export {
  downloadAudioBytes,
  isGoogleVideoUrl,
} from "./innertube/chunkedAudioDownload";
export type { AudioDownloadOptions } from "./innertube/chunkedAudioDownload";

// response mappers from the ytmusic package
export {
  coverFromThumbnail,
  getSearchItems,
  hasExplicitBadge,
  mapInnertubeAlbumDetails,
  mapInnertubeBrowseTracks,
  mapInnertubePlaylistDetails,
  mapInnertubeTrack,
  mapSearchResponse,
  parseDurationMs,
  parsePlayCount,
  toSquareArtworkUrl,
} from "@air/ytmusic";

// visitor session
export { initClientVisitorSession } from "./session/visitorSession";

// playlists and video metadata
export { fetchYoutubePlaylist } from "./playlist/youtubePlaylist";
export type { YoutubePlaylist } from "./playlist/youtubePlaylist";
export type { YoutubePlaylistTrack } from "./playlist/youtubePlaylistTracks";
export { fetchYoutubeVideoMeta } from "./playlist/youtubeVideoMeta";
export type { YoutubeVideoMeta } from "./playlist/youtubeVideoMeta";

// URL parsing and thumbnail helpers
export {
  YOUTUBE_THUMBNAIL_HOST,
  isYoutubeHost,
  playlistIdFromYoutube,
  videoIdFromYoutube,
  youtubeThumbnailUrl,
} from "./playlist/youtubeUrl";

// TV sign-in sessions and OAuth
export {
  GOOGLE_OAUTH2_AUTHORIZE_URL,
  buildGoogleOAuth2AuthorizeUrl,
  completeYoutubeTvSignIn,
  getYoutubeAuthTokens,
  getYoutubePageId,
  getYoutubeSessionKey,
  isYoutubeSignedIn,
  selectYoutubePageId,
  signOutYoutube,
  startYoutubeTvSignIn,
} from "./auth/youtubeAuthSession";
export type { TvDeviceCode } from "./auth/tvDeviceFlow";
export { YoutubeAuthError } from "./auth/tvTokens";
export type { YoutubeAuthTokens } from "./auth/tvTokens";

// account listing and preferences
export {
  fetchYoutubeAccount,
  fetchYoutubeAccounts,
  selectedYoutubeAccount,
} from "./auth/youtubeAccount";
export type { YoutubeAccount } from "./auth/youtubeAccount";
export {
  prefersAccountPlayback,
  prefersSignInPrompt,
  prefersSignOutWithAir,
  useYoutubePreferences,
} from "./auth/youtubePreferences";

// sign-in request signalling
export {
  declineYoutubeSignIn,
  isBotCheckError,
  isYoutubeSignInDeclined,
  onYoutubeAuthChanged,
  onYoutubeSignInRequested,
  requestYoutubeSignIn,
} from "./auth/signInRequest";

// TV audio streams
export { openTvAudioStream, resolveTvAudioStream } from "./tv/tvAudio";
export type { TvAudioStream, TvProgressiveAudioStream } from "./tv/tvAudio";

// account playlists and album playlists
export {
  fetchYoutubeAccountPlaylists,
  isPersonalYoutubeSystemPlaylist,
} from "./account/accountPlaylists";
export type { YoutubeAccountPlaylist } from "./account/accountPlaylists";
export { isAlbumPlaylistId } from "@air/ytmusic";
