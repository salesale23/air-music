/** Shortcuts registered with the OS while the overlay is running. */
export interface GlobalShortcutsSettings {
  toggleOverlay: string;
  quickLikeSong: string;
  playPause: string;
  nextTrack: string;
  prevTrack: string;
  seekForward: string;
  seekBackward: string;
  volumeUp: string;
  volumeDown: string;
  toggleMute: string;
  showMainWindow: string;
}

/** Global actions the user may leave unbound; the two overlay actions cannot. */
export const OPTIONAL_GLOBAL_ACTIONS = [
  "playPause",
  "nextTrack",
  "prevTrack",
  "seekForward",
  "seekBackward",
  "volumeUp",
  "volumeDown",
  "toggleMute",
  "showMainWindow",
] as const satisfies readonly (keyof GlobalShortcutsSettings)[];

export type OptionalGlobalAction = (typeof OPTIONAL_GLOBAL_ACTIONS)[number];

/** In-window shortcuts active while the main player window has focus. */
export interface MainAppShortcutsSettings {
  playPause: string;
  nextTrack: string;
  prevTrack: string;
  seekForward: string;
  seekBackward: string;
  volumeUp: string;
  volumeDown: string;
  toggleMute: string;
  search: string;
  toggleQueue: string;
  toggleFullscreen: string;
}

/** In-window shortcuts for the compact miniplayer window. */
export interface MiniplayerShortcutsSettings {
  playPause: string;
  nextTrack: string;
  prevTrack: string;
  likeTrack: string;
  seekForward: string;
  seekBackward: string;
  volumeUp: string;
  volumeDown: string;
  focusMainWindow: string;
}

export interface ShortcutsSettings {
  global: GlobalShortcutsSettings;
  mainApp: MainAppShortcutsSettings;
  miniplayer: MiniplayerShortcutsSettings;
}

export const DEFAULT_SHORTCUTS: ShortcutsSettings = {
  global: {
    toggleOverlay: "Alt+Shift+O",
    quickLikeSong: "Alt+Shift+L",
    playPause: "",
    nextTrack: "",
    prevTrack: "",
    seekForward: "",
    seekBackward: "",
    volumeUp: "",
    volumeDown: "",
    toggleMute: "",
    showMainWindow: "",
  },
  mainApp: {
    playPause: "Space",
    nextTrack: "Control+Right",
    prevTrack: "Control+Left",
    seekForward: "Right",
    seekBackward: "Left",
    volumeUp: "Up",
    volumeDown: "Down",
    toggleMute: "M",
    search: "/",
    toggleQueue: "Q",
    toggleFullscreen: "F",
  },
  miniplayer: {
    playPause: "Space",
    nextTrack: "]",
    prevTrack: "[",
    likeTrack: "L",
    seekForward: "Right",
    seekBackward: "Left",
    volumeUp: "Up",
    volumeDown: "Down",
    focusMainWindow: "F",
  },
};

export type ShortcutScope = "global" | "mainApp" | "miniplayer";
