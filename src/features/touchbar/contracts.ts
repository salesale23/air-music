export interface TouchBarLabels {
  previous: string;
  next: string;
  play: string;
  pause: string;
  openAir: string;
  quitAir: string;
}

export interface TouchBarWordData {
  timeMs: number;
  endMs: number;
  text: string;
}

export interface TouchBarActiveLine {
  text: string;
  timeMs: number;
  durationMs?: number;
  words?: TouchBarWordData[];
  isInstrumental?: boolean;
}

export interface TouchBarTrackInfo {
  id?: string;
  title: string;
  artist: string;
  album?: string;
  cover?: string | null;
  durationMs?: number;
}

export type TouchBarPlaybackStatus =
  "playing" | "paused" | "loading" | "buffering" | "idle" | "error";

export type TouchBarRepeatMode = "off" | "all" | "one";

export interface TouchBarStatePayload {
  status: TouchBarPlaybackStatus;
  track: TouchBarTrackInfo | null;
  positionMs: number;
  durationMs: number;
  volume: number;
  isLiked: boolean;
  shuffle: boolean;
  repeat: TouchBarRepeatMode;
  activeLine: TouchBarActiveLine | null;
  activeLyricText?: string;
  nextLyricText?: string;
  offsetMs?: number;
  currentRoute?: string;
  isFullscreen?: boolean;
  hasSyncedLyrics?: boolean;
  syncedLines?: TouchBarActiveLine[];
  activeIndex?: number;
  /** localized taskbar/toolbar tooltips for the main process */
  labels?: TouchBarLabels;
}

export type TouchBarActionType =
  | "togglePlay"
  | "play"
  | "pause"
  | "next"
  | "prev"
  | "seek"
  | "like"
  | "volume"
  | "adjustOffset"
  | "navigate"
  | "toggleShuffle"
  | "toggleFullscreen"
  | "restoreMainWindow"
  | "closeOverlay";

export interface TouchBarAction {
  type: TouchBarActionType;
  payload?: TouchBarActionPayload;
}

/** the fields touch bar actions carry; each handler reads the one its action uses (and checks it) */
export interface TouchBarActionPayload {
  /** seek */
  positionMs?: number;
  /** volume, 0..1 */
  volume?: number;
  /** adjustOffset */
  deltaMs?: number;
  /** navigate */
  route?: string;
}
