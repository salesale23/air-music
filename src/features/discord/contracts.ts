// Shared Discord rich presence contracts: settings, track payloads and status.
export type DiscordStatusDisplayType =
  "artist" | "title" | "artist_title" | "title_artist" | "app";

export interface DiscordRpcSettings {
  enabled: boolean;
  showArtwork: boolean;
  showArtistSmallImage: boolean;
  showTime: boolean;
  showPaused: boolean;
  showButton: boolean;
  showDownloadButton: boolean;
  showProfileLink: boolean;
  showIdle: boolean;
  statusDisplayType: DiscordStatusDisplayType;
}

export interface DiscordRpcTrackInfo {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  coverUrl?: string;
  durationMs: number;
}

export type DiscordRpcStatus =
  "playing" | "paused" | "loading" | "buffering" | "idle" | "error";

export interface DiscordRpcStatePayload {
  status: DiscordRpcStatus;
  track: DiscordRpcTrackInfo | null;
  positionMs: number;
  durationMs: number;
  artistImageUrl?: string;
  profileUsername?: string;
  /** Localized wording for the main-process status text and button labels. */
  labels?: DiscordRpcLabels;
}

export interface DiscordRpcLabels {
  listenOnAir: string;
  myProfile: string;
  downloadAir: string;
  listeningToAir: string;
  notListeningNow: string;
  unknownTitle: string;
  unknownArtist: string;
  pausedSuffix: string;
}

// Display mode applied unless the user picks another one.
const DEFAULT_STATUS_DISPLAY: DiscordStatusDisplayType = "app";

export const DEFAULT_DISCORD_SETTINGS: DiscordRpcSettings = {
  enabled: true,
  statusDisplayType: DEFAULT_STATUS_DISPLAY,
  showArtwork: true,
  showArtistSmallImage: true,
  showTime: true,
  showPaused: true,
  showButton: true,
  showDownloadButton: true,
  showProfileLink: false,
  showIdle: true,
};

export interface DiscordConnectionStatus {
  connected: boolean;
  username?: string;
  avatarUrl?: string;
  viaArrpc?: boolean;
}
