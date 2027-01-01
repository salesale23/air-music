// Socket protocol for realtime updates, mirrored from the api module
// (`src/modules/realtime/protocol`) minus the listening rooms: staging replies
// `room.*` with `unknown_type`; those room types belong to the Plus build.
import type {
  Notification as NoticeItem,
  Share as SharedItem,
} from "@/shared/contracts";

export const PROTOCOL_VERSION = 1 as const;
export const WS_PATH = "/v1/realtime/ws" as const;

const CLOSE_CODE_TABLE = {
  helloTimeout: 4000,
  badHello: 4001,
  unauthorized: 4003,
  sessionExpired: 4004,
  rateLimited: 4008,
  slowConsumer: 4009,
  shuttingDown: 4100,
} as const;

export const CLOSE_CODES = CLOSE_CODE_TABLE;

type EpochMs = number;
type MaybeNumber = number | null;
type MaybeNowPlaying = NowPlaying | null;

export type TrackArtistRef = {
  id?: string;
  name: string;
};

type ArtistRefList = TrackArtistRef[];

/** Track snapshot of a now-playing state, as stored by the catalog. */
export type NowPlayingTrack = {
  id: string;
  title: string;
  artists: ArtistRefList;
  /** null when the catalog has no record of the track */
  durationMs: MaybeNumber;
  coverUrl?: string;
  explicit?: boolean;
};

export type NowPlaying = {
  userId: string;
  track: TrackSnapshot;
  positionMs: number;
  serverTime: number;
  playing: boolean;
  updatedAt: number;
};

type TrackSnapshot = NowPlayingTrack;

type EmptyPayload = Record<string, never>;

export type HelloPayload = {
  token: string;
  deviceId?: string;
  platform?: string;
  clientVersion?: string;
};

export type HelloResult = {
  userId: string;
  connectionId: string;
  serverTime: number;
  tokenExpiresAt: EpochMs;
};

// request/response shapes referenced from the map below
type TimeSyncExchange = {
  payload: { t0: number };
  result: {
    t0: number;
    serverTime: number;
  };
};

type AuthRefreshExchange = {
  payload: { token: string };
  result: {
    tokenExpiresAt: EpochMs;
  };
};

type PingExchange = {
  payload: EmptyPayload;
  result: { serverTime: number };
};

type NowPlayingUpdateExchange = {
  payload: {
    trackId: string;
    positionMs: number;
    playing: boolean;
  };
  result: {
    nowPlaying: NowPlaying;
  };
};

type NowPlayingClearExchange = {
  payload: EmptyPayload;
  result: EmptyPayload;
};

type NowPlayingWatchExchange = {
  payload: { userId: string };
  result: {
    userId: string;
    online: boolean;
    nowPlaying: MaybeNowPlaying;
  };
};

type NowPlayingUnwatchExchange = {
  payload: { userId: string };
  result: EmptyPayload;
};

export type ClientRequestMap = {
  hello: {
    payload: HelloPayload;
    result: HelloResult;
  };
  "time.sync": TimeSyncExchange;
  ping: PingExchange;
  "auth.refresh": AuthRefreshExchange;
  /** the listener reports a track id; the server resolves the rest */
  "np.update": NowPlayingUpdateExchange;
  "np.clear": NowPlayingClearExchange;
  "np.watch": NowPlayingWatchExchange;
  "np.unwatch": NowPlayingUnwatchExchange;
};

type RequestKey = keyof ClientRequestMap;
export type ClientRequestType = RequestKey;
export type ClientPayload<K extends ClientRequestType> =
  ClientRequestMap[K]["payload"];
export type ClientResult<K extends ClientRequestType> =
  ClientRequestMap[K]["result"];

// server push payloads
type NowPlayingChangedEvent = {
  userId: string;
  online: boolean;
  nowPlaying: MaybeNowPlaying;
};

type NowPlayingRevokedEvent = {
  userId: string;
};

type NotificationEvent = {
  notification: NoticeItem;
  unreadCount: number;
};

type ShareEvent = {
  share: SharedItem;
};

type SessionExpiringEvent = {
  tokenExpiresAt: EpochMs;
};

export type ServerEventMap = {
  "np.changed": NowPlayingChangedEvent;
  "np.revoked": NowPlayingRevokedEvent;
  "notification.new": NotificationEvent;
  "share.new": ShareEvent;
  "session.expiring": SessionExpiringEvent;
};

type EventKey = keyof ServerEventMap;
export type ServerEventType = EventKey;

const ERROR_CODES = [
  "bad_request",
  "unknown_type",
  "not_authenticated",
  "already_authenticated",
  "unauthorized",
  "forbidden",
  "not_found",
  "rate_limited",
  "watch_limit",
  "profile_private",
  "plus_required",
  "internal",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ServerError = {
  code: ErrorCode;
  message: string;
};

type ResponseOk = { re: string; ok: true; result: unknown };
type ResponseError = { re: string; ok: false; error: ServerError };
type PushEvent = { event: string; payload: unknown };
export type ServerMessage = ResponseOk | ResponseError | PushEvent;
