export type OverlayPosition = "top-left" | "top-center" | "top-right";

export interface OverlaySettings {
  enabled: boolean;
  position: OverlayPosition;
  shortcut: string;
  autoShowOnMinimize: boolean;
  /** raise the floating overlay when the main window is minimised or hidden to the tray */
  showOverlayOnMinimize: boolean;
  alwaysOnTop: boolean;
  /** raise the overlay whenever the main window loses focus as well */
  autoShowOnBlur: boolean;
  /** put the overlay back where it was last dragged rather than at the chosen corner */
  rememberPosition: boolean;
  /** exact screen coordinates (px), used while rememberPosition is on and this is set */
  customPosition?: { x: number; y: number } | null;
}

export interface OverlayTrackInfo {
  title: string;
  artist: string;
  album?: string;
  cover?: string | null;
  coverUrl?: string;
  durationMs?: number;
  id?: string;
}

export interface OverlayLyrics {
  trackId: string;
  /** every sung line carries word timings */
  wordLevel: boolean;
  lines: OverlayLyricLine[];
}

export interface OverlayLyricLine {
  t: number;
  /** empty for an instrumental break */
  text: string;
  words?: OverlayLyricWord[];
  romanization?: string;
}

export interface OverlayLyricWord {
  /** start and end in ms into the track (the lyrics offset already applied) */
  t: number;
  e: number;
  text: string;
}

export interface OverlayStatePayload {
  status: "playing" | "paused" | "loading" | "buffering" | "idle" | "error";
  track: OverlayTrackInfo | null;
  positionMs: number;
  positionAt?: number;
  playbackRate?: number;
  durationMs: number;
  volume: number;
  isLiked: boolean;
  /** initial state only: is the overlay window on screen right now */
  visible?: boolean;
  /** the line- or word-synced lyrics of the track; null for plain lyrics or none */
  lyrics?: OverlayLyrics | null;
  /** the pixel mascot easter egg on the lyrics tray dances */
  mascot?: boolean;
  accent?: string;
  /** openMainOnClick (a single click anywhere on the card) or the legacy openMainOnDoubleClick */
  openMainOnClick?: boolean;
  openMainOnDoubleClick?: boolean;
}

export interface OverlayAction {
  type:
    | "togglePlay"
    | "play"
    | "pause"
    | "next"
    | "prev"
    | "seek"
    | "seekBy"
    | "toggleMute"
    | "like"
    | "volumeUp"
    | "volumeDown"
    | "setVolume"
    | "focusMainWindow"
    | "closeOverlay"
    // the overlay page moves its own window with the cursor (Windows)
    | "dragStart"
    | "dragEnd"
    // the lyrics tray under the card asks for a taller window ({ open: boolean })
    | "lyricsTray";
  payload?: OverlayActionPayload;
}

/** what overlay actions may carry; each handler reads (and checks) the one field its action uses */
export interface OverlayActionPayload {
  /** seek */
  positionMs?: number;
  /** seekBy */
  deltaMs?: number;
  /** setVolume, 0..1 */
  volume?: number;
  /** lyricsTray */
  open?: boolean;
  /** like, from the global shortcut while the main window is hidden */
  fromGlobalShortcut?: boolean;
}
