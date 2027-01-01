import { accountApi as accountEndpoints } from "./endpoints/account";
import { authApi as authEndpoints } from "./endpoints/auth";
import { catalogApi as catalogEndpoints } from "./endpoints/catalog";
import { friendsApi as friendsEndpoints } from "./endpoints/friends";
import { hiddenApi as hiddenEndpoints } from "./endpoints/hidden";
import { historyApi as historyEndpoints } from "./endpoints/history";
import { request as sendRequest } from "./http/request";
import type { EdgeKeyAnswer as EdgeKeyResponse } from "./edgeKey";
import { solveEdgeChallenge as solvePuzzle } from "./edgeChallengeSolver";
import type { EdgeChallengePayload as EdgeChallengeInput } from "./edgeChallengeSolver";
import { importsApi as importsEndpoints } from "./endpoints/imports";
import { libraryApi as libraryEndpoints } from "./endpoints/library";
import { notificationsApi as notificationsEndpoints } from "./endpoints/notifications";
import { sharesApi as sharesEndpoints } from "./endpoints/shares";
import { lyricsApi as lyricsEndpoints } from "./endpoints/lyrics";
import { playlistsApi as playlistsEndpoints } from "./endpoints/playlists";
import { profileApi as profileEndpoints } from "./endpoints/profile";
import { waveApi as waveEndpoints } from "./endpoints/wave";
import type {
  ApiProfileModule as ProfileModuleShape,
  MyProfileResponse as MyProfilePayload,
  ProfileIdentityInput as IdentityPayload,
  ProfileLayoutBody as LayoutPayload,
  ProfileMediaContentType as MediaContentType,
  ProfileMediaImage as MediaImageShape,
  ProfileMediaKind as MediaKind,
  ProfileMediaUpload as MediaUploadTicket,
  ProfileModuleInfo as ModuleInfoShape,
  ProfileViewResponse as ProfileViewPayload,
  SearchType as SearchTypeSrc,
  Cover as CoverSrc,
  ApiCover as ApiCoverSrc,
  ApiTrack as ApiTrackSrc,
  TrackDetails as TrackDetailsSrc,
  SearchArtistItem as SearchArtistSrc,
  SearchAlbumItem as SearchAlbumSrc,
  SearchPlaylistItem as SearchPlaylistSrc,
  SearchResult as SearchResultSrc,
  SearchResponse as SearchResponseSrc,
  ArtistAlbum as ArtistAlbumSrc,
  ArtistRelease as ArtistReleaseSrc,
  ArtistDetails as ArtistDetailsSrc,
  AlbumDetails as AlbumDetailsSrc,
  CatalogPlaylistDetails as CatalogPlaylistSrc,
  RadioTrack as RadioTrackSrc,
  RadioResponse as RadioResponseSrc,
  UserPlaylist as UserPlaylistSrc,
  UserPlaylistItem as UserPlaylistItemSrc,
  UserPlaylistDetails as UserPlaylistDetailsSrc,
  LikedTracksPage as LikedTracksPageSrc,
  LyricsSyncLevel as LyricsSyncSrc,
  LyricsCandidate as LyricsCandidateSrc,
  LyricsStreamEvent as LyricsStreamSrc,
  ImportReview as ImportReviewSrc,
  ImportReviewDecision as ImportReviewDecisionSrc,
  ImportJob as ImportJobSrc,
  PublicUser as PublicUserSrc,
  UserProfile as UserProfileSrc,
  UserPrivacySettings as UserPrivacySrc,
  AuthTokens as AuthTokensSrc,
  PlaybackContextType as PlaybackContextTypeSrc,
  PlaybackContext as PlaybackContextSrc,
  RecordPlaybackEventRequest as PlaybackEventRequestSrc,
  PlaybackHistoryItem as PlaybackHistoryItemSrc,
  PlaybackHistoryResponse as PlaybackHistoryResponseSrc,
  PopularTimeWindow as PopularTimeWindowSrc,
  PopularTrackItem as PopularTrackItemSrc,
  PopularTracksResponse as PopularTracksResponseSrc,
  PopularAlbumsResponse as PopularAlbumsResponseSrc,
  MostSavedResponse as MostSavedResponseSrc,
  MostSavedType as MostSavedTypeSrc,
} from "../contracts";

import {
  ApiError as ApiFailure,
  resolveApiErrorMessage as resolveApiError,
} from "./apiError";
export { ApiFailure as ApiError, resolveApiError as resolveApiErrorMessage };

import {
  mediaUrl as buildMediaUrl,
  toMaxQualityAvatarUrl as toHighQualityAvatarUrl,
} from "./media";
export {
  buildMediaUrl as mediaUrl,
  toHighQualityAvatarUrl as toMaxQualityAvatarUrl,
};

import { call as callApi, type CallOptions as CallSettings } from "./call";
export { callApi as call };
export type CallOptions = CallSettings;

export type PublicPlaylistSearchItem =
  import("./endpoints/playlists").PublicPlaylistSearchItem;
export type UserPlaylistRead = import("./endpoints/playlists").UserPlaylistRead;
export type HiddenItem = import("./endpoints/hidden").HiddenItem;
export type HiddenKind = import("./endpoints/hidden").HiddenKind;
export type WaveBatch = import("./endpoints/wave").WaveBatch;
export type WaveDiscovery = import("./endpoints/wave").WaveDiscovery;
export type WaveOptions = import("./endpoints/wave").WaveOptions;
export type WaveStyle = import("./endpoints/wave").WaveStyle;
export type PublicProfileSearchItem =
  import("./endpoints/profile").PublicProfileSearchItem;
export type AccountConnection = import("./endpoints/account").AccountConnection;
export type AccountSession = import("./endpoints/account").AccountSession;
export type AccountSessionsAnswer =
  import("./endpoints/account").AccountSessionsAnswer;
export type ConnectionProvider =
  import("./endpoints/account").ConnectionProvider;
export type MyProfileAnswer = import("./endpoints/profile").MyProfileAnswer;
export type ProfileIdentityBody =
  import("./endpoints/profile").ProfileIdentityBody;
export type ProfileLayoutBody = import("./endpoints/profile").ProfileLayoutBody;
export type ProfileModuleCatalogueAnswer =
  import("./endpoints/profile").ProfileModuleCatalogueAnswer;
export type ProfileViewAnswer = import("./endpoints/profile").ProfileViewAnswer;

export type {
  SearchTypeSrc as SearchType,
  CoverSrc as Cover,
  ApiCoverSrc as ApiCover,
  ApiTrackSrc as ApiTrack,
  TrackDetailsSrc as ApiTrackDetails,
  SearchArtistSrc as ApiArtist,
  SearchAlbumSrc as ApiAlbum,
  SearchPlaylistSrc as ApiPlaylist,
  SearchResultSrc as ApiSearchItem,
  SearchResponseSrc as SearchResponse,
  ArtistAlbumSrc as ApiArtistAlbum,
  ArtistReleaseSrc as ApiArtistRelease,
  ArtistDetailsSrc as ApiArtistDetails,
  AlbumDetailsSrc as ApiAlbumDetails,
  CatalogPlaylistSrc as ApiCatalogPlaylistDetails,
  RadioTrackSrc as ApiRadioTrack,
  RadioResponseSrc as RadioResponse,
  UserPlaylistSrc as ApiUserPlaylist,
  UserPlaylistItemSrc as ApiUserPlaylistItem,
  UserPlaylistDetailsSrc as ApiUserPlaylistDetails,
  LikedTracksPageSrc as ApiLikedTracksPage,
  LyricsSyncSrc as LyricsSyncLevel,
  LyricsCandidateSrc as LyricsCandidate,
  LyricsStreamSrc as LyricsStreamEvent,
  ImportReviewSrc as ImportReview,
  ImportReviewDecisionSrc as ImportReviewDecision,
  ImportJobSrc as ImportJob,
  PublicUserSrc as PublicUser,
  UserProfileSrc as UserProfile,
  UserPrivacySrc as UserPrivacySettings,
  AuthTokensSrc as AuthTokens,
  PlaybackContextTypeSrc as PlaybackContextType,
  PlaybackContextSrc as PlaybackContext,
  PlaybackEventRequestSrc as RecordPlaybackEventRequest,
  PlaybackHistoryItemSrc as PlaybackHistoryItem,
  PlaybackHistoryResponseSrc as PlaybackHistoryResponse,
  PopularTimeWindowSrc as PopularTimeWindow,
  PopularTrackItemSrc as PopularTrackItem,
  PopularTracksResponseSrc as PopularTracksResponse,
  PopularAlbumsResponseSrc as PopularAlbumsResponse,
  MostSavedResponseSrc as MostSavedResponse,
  MostSavedTypeSrc as MostSavedType,
};

type EdgeChallengeReply = {
  challenge: EdgeChallengeInput | null;
  rotatesAt: string | null;
};

type RequestBodyMethod = "PATCH" | "POST" | "PUT";

const getJson = <T>(path: string): Promise<T> => {
  const options = { method: "GET", path };
  return sendRequest(options) as Promise<T>;
};

const sendJson = <T>(
  method: RequestBodyMethod,
  path: string,
  payload: unknown,
): Promise<T> => {
  return sendRequest({
    method,
    path,
    body: JSON.stringify(payload),
  }) as Promise<T>;
};

export const api = {
  fetchEdgeKey: async (): Promise<EdgeKeyResponse> => {
    const reply = (await sendRequest({
      method: "GET",
      path: "/v1/edge/challenge",
      allowRefresh: false,
    })) as EdgeChallengeReply;
    if (!reply.challenge || !reply.rotatesAt) {
      const missingKey = null as unknown as string;
      return { key: missingKey, rotatesAt: "" };
    }
    const key = await solvePuzzle(reply.challenge);
    return { key, rotatesAt: reply.rotatesAt };
  },
  getProfileModule: (
    profileRef: string,
    moduleId: string,
  ): Promise<ProfileModuleShape> => {
    const refSegment = encodeURIComponent(profileRef);
    const moduleSegment = encodeURIComponent(moduleId);
    return getJson<ProfileModuleShape>(
      `/v1/profiles/${refSegment}/modules/${moduleSegment}`,
    );
  },
  getProfileModules: (): Promise<{ items: ModuleInfoShape[] }> => {
    return getJson<{ items: ModuleInfoShape[] }>("/v1/profile-modules");
  },
  ...authEndpoints,
  ...accountEndpoints,
  ...catalogEndpoints,
  ...libraryEndpoints,
  ...playlistsEndpoints,
  ...importsEndpoints,
  ...lyricsEndpoints,
  ...historyEndpoints,
  ...friendsEndpoints,
  ...notificationsEndpoints,
  ...sharesEndpoints,
  ...hiddenEndpoints,
  ...waveEndpoints,
  ...profileEndpoints,
  getMyProfile: (): Promise<MyProfilePayload> => {
    return getJson<MyProfilePayload>("/v1/me/profile");
  },
  getProfile: (profileRef: string): Promise<ProfileViewPayload> => {
    const refSegment = encodeURIComponent(profileRef);
    return getJson<ProfileViewPayload>(`/v1/profiles/${refSegment}`);
  },
  saveProfileLayout: (layout: LayoutPayload): Promise<MyProfilePayload> => {
    return sendJson<MyProfilePayload>("PUT", "/v1/me/profile/layout", layout);
  },
  saveProfileIdentity: (input: IdentityPayload): Promise<MyProfilePayload> => {
    return sendJson<MyProfilePayload>("PATCH", "/v1/me/profile", input);
  },
  createMediaUpload: (
    mediaKind: MediaKind,
    mediaType: MediaContentType,
    sizeBytes: number,
  ): Promise<MediaUploadTicket> => {
    const kindSegment = encodeURIComponent(mediaKind);
    return sendJson<MediaUploadTicket>(
      "POST",
      `/v1/me/media/${kindSegment}/uploads`,
      { contentType: mediaType, size: sizeBytes },
    );
  },
  finishMediaUpload: (
    mediaKind: MediaKind,
    uploadToken: string,
    image?: MediaImageShape,
  ): Promise<{ url: string }> => {
    const kindSegment = encodeURIComponent(mediaKind);
    const payload = image
      ? { uploadId: uploadToken, image }
      : { uploadId: uploadToken };
    return sendJson<{ url: string }>(
      "PUT",
      `/v1/me/media/${kindSegment}`,
      payload,
    );
  },
  removeMedia: (mediaKind: MediaKind): Promise<void> => {
    const kindSegment = encodeURIComponent(mediaKind);
    return sendRequest({
      method: "DELETE",
      path: `/v1/me/media/${kindSegment}`,
    }) as Promise<void>;
  },
};
