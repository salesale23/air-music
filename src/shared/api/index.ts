// Public surface of the API layer. Features import client, error, cache and
// contract types from here; each name is re-exported from its owning module.

// client, media helpers, error class and the catalog/playback/wave types
export { api, ApiError, mediaUrl, toMaxQualityAvatarUrl } from "./api";
export { resolveApiErrorMessage } from "./api";
export type {
  PublicPlaylistSearchItem,
  PublicProfileSearchItem,
  HiddenItem,
  HiddenKind,
  WaveBatch,
  WaveDiscovery,
  WaveOptions,
  WaveStyle,
} from "./api";
export {
  DEFAULT_PRIMARY_API,
  getApiBaseUrl,
  isLocalOnlyBaseUrl,
} from "./baseUrl";
export {
  initLocalCache,
  scheduleLocalCachePush,
  localCacheAccountKey,
} from "./localCache";
export { initEdgeKey } from "./edgeKey";
export {
  HumanCheckCancelledError,
  humanCheckOrigin,
  humanCheckPageUrl,
  setHumanCheckPrompt,
} from "./humanCheck";
export type {
  HumanCheckAction,
  HumanCheckMode,
  HumanCheckRequest,
} from "./humanCheck";

// search, catalog, lyrics, import and history API shapes
export {
  type SearchType,
  type ApiCover,
  type ApiTrack,
  type ApiArtist,
  type ApiAlbum,
  type ApiPlaylist,
  type ApiSearchItem,
  type SearchResponse,
  type ApiTrackDetails,
  type ApiRadioTrack,
  type RadioResponse,
  type ApiAlbumDetails,
  type ApiArtistAlbum,
  type ApiArtistRelease,
  type ApiArtistDetails,
  type ApiCatalogPlaylistDetails,
  type ApiUserPlaylist,
  type ApiUserPlaylistItem,
  type ApiUserPlaylistDetails,
  type ApiLikedTracksPage,
  type LyricsSyncLevel,
  type LyricsCandidate,
  type LyricsStreamEvent,
  type ImportJob,
  type ImportReview,
  type ImportReviewDecision,
  type PlaybackContextType,
  type PlaybackContext,
  type RecordPlaybackEventRequest,
  type PlaybackHistoryItem,
  type PlaybackHistoryResponse,
  type PopularTimeWindow,
  type PopularTrackItem,
  type PopularTracksResponse,
} from "./api";

// profile contract types live in the shared contracts package
export type {
  PublicUser,
  UserProfile,
  UserPrivacySettings,
  MyProfileResponse,
  ProfileDiscord,
  ProfileIdentityFields,
  ProfileIdentityInput,
  ProfileMediaContentType,
  ProfileMediaKind,
  ApiProfileModule,
  ApiProfileTrack,
  ApiProfileCover,
  ProfileLayout,
  ProfileModuleInfo,
  ProfileModuleType,
  ProfileLayoutModule,
  ProfileLayoutEntry,
  ProfileLayoutBody,
  ProfileModuleVisibility,
  ProfileViewResponse,
} from "@/shared/contracts";

// profile answer and account session shapes
export {
  type MyProfileAnswer,
  type ProfileIdentityBody,
  type ProfileLayoutBody as ProfileLayoutRequestBody,
  type ProfileModuleCatalogueAnswer,
  type ProfileViewAnswer,
  type AccountConnection,
  type AccountSession,
  type AccountSessionsAnswer,
  type ConnectionProvider,
} from "./api";

// auth session storage and accessors
export {
  getAuthSession,
  setAuthSession,
  getSessionExpiryMs,
  refreshAuthSession,
  clearAuthSession,
} from "./auth-session";
export type { AuthUser, AuthTokens } from "./auth-session";

// track adapters and artist normalisation
export {
  toClientTrack,
  toContractTrack,
  formatArtists,
  artistNameOf,
  normalizeTrackArtists,
} from "./track";
export type { ArtistLike } from "./track";

// local import, local playlist and sign-out task registries
export {
  registerLocalImportHandler,
  LOCAL_IMPORT_PREFIX,
} from "./localImports";
export type { LocalImportHandler } from "./localImports";

export {
  LOCAL_PLAYLIST_PREFIX,
  isLocalPlaylistId,
  createLocalPlaylist,
  getLocalPlaylist,
  listLocalPlaylists,
  readLocalPlaylistDetails,
  deleteLocalPlaylist,
} from "./localPlaylists";
export { registerSignOutTask, runSignOutTasks } from "./signOutTasks";
