import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { OverlayPosition, OverlaySettings } from "../contracts";
import { normalizeShortcutToEnglish } from "../lib/shortcutUtils";

type Coordinates = { x: number; y: number };
type OverlayPatch = Partial<OverlaySettings>;
type OverlaySet = (partial: Partial<OverlaySettingsState>) => void;

const DEFAULTS: OverlaySettings = {
  enabled: true,
  position: "top-center",
  shortcut: "Alt+Shift+O",
  autoShowOnMinimize: true,
  showOverlayOnMinimize: true,
  alwaysOnTop: true,
  autoShowOnBlur: false,
  rememberPosition: false,
  customPosition: null,
};

const LOCAL_ONLY_DEFAULTS = {
  showLyrics: true,
  openMainOnClick: true,
  openMainOnDoubleClick: true,
  mascot: false,
  mascotUnlocked: false,
} as const;

interface OverlaySettingsState extends OverlaySettings {
  /** the pixel mascot easter egg on the overlay's lyrics tray (off until switched on) */
  mascot: boolean;
  /** its switch shows in the overlay settings once found (five clicks on the overlay tab) */
  mascotUnlocked: boolean;
  /** exact overlay coordinates (px); null clears back to the chosen corner */
  customPosition: Coordinates | null;
  /** the lyrics tray under the overlay card (the overlay page gets it with the player state) */
  showLyrics: boolean;
  openMainOnDoubleClick: boolean;
  /** a single click anywhere on the overlay card brings the main window up */
  openMainOnClick: boolean;
  unlockMascot: () => void;
  setMascot: (mascot: boolean) => void;
  setOpenMainOnDoubleClick: (openMainOnDoubleClick: boolean) => void;
  setOpenMainOnClick: (openMainOnClick: boolean) => void;
  setShowLyrics: (showLyrics: boolean) => void;
  setCustomPosition: (pos: Coordinates | null) => void;
  setEnabled: (enabled: boolean) => void;
  setPosition: (position: OverlayPosition) => void;
  setShortcut: (shortcut: string) => void;
  setAutoShowOnMinimize: (autoShowOnMinimize: boolean) => void;
  setShowOverlayOnMinimize: (showOverlayOnMinimize: boolean) => void;
  setAlwaysOnTop: (alwaysOnTop: boolean) => void;
  setAutoShowOnBlur: (autoShowOnBlur: boolean) => void;
  setRememberPosition: (rememberPosition: boolean) => void;
}

function forwardToElectron(patch: OverlayPatch): void {
  if (typeof window === "undefined") return;
  window.airElectron?.updateOverlaySettings?.(patch);
}

/** store the patch and mirror it to the electron overlay manager */
function commitPatch(set: OverlaySet, patch: OverlayPatch): void {
  set(patch);
  forwardToElectron(patch);
}

/** both minimize switches follow the same value: the persisted one and the live one */
function setMinimizeMirror(set: OverlaySet, value: boolean): void {
  commitPatch(set, { autoShowOnMinimize: value, showOverlayOnMinimize: value });
  window.airElectron?.setShowOverlayOnMinimize?.(value);
}

function sanitizeCustomPosition(pos: Coordinates | null): Coordinates | null {
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) return null;
  return { x: Math.round(pos.x), y: Math.round(pos.y) };
}

function normalizeStoredShortcut(raw: string): string {
  return normalizeShortcutToEnglish(raw) || DEFAULTS.shortcut;
}

function migratePersisted(state: OverlaySettingsState | undefined): void {
  if (!state) return;
  if (typeof state.openMainOnClick !== "boolean") state.openMainOnClick = true;
  if (typeof state.showOverlayOnMinimize !== "boolean") {
    state.showOverlayOnMinimize = state.autoShowOnMinimize !== false;
  }
  if (state.shortcut) state.shortcut = normalizeStoredShortcut(state.shortcut);
}

function buildStoreState(set: OverlaySet): OverlaySettingsState {
  const localSetters = {
    setShowLyrics: (showLyrics: boolean) => set({ showLyrics }),
    setOpenMainOnClick: (openMainOnClick: boolean) => set({ openMainOnClick }),
    setOpenMainOnDoubleClick: (openMainOnDoubleClick: boolean) =>
      set({ openMainOnDoubleClick }),
    setMascot: (mascot: boolean) => set({ mascot }),
    unlockMascot: () => set({ mascotUnlocked: true }),
  };
  return {
    ...DEFAULTS,
    ...LOCAL_ONLY_DEFAULTS,
    customPosition: null,
    ...localSetters,
    setEnabled: (enabled) => commitPatch(set, { enabled }),
    setPosition: (position) => commitPatch(set, { position }),
    setShortcut: (rawShortcut) => {
      const shortcut = normalizeStoredShortcut(rawShortcut);
      set({ shortcut });
      forwardToElectron({ shortcut });
    },
    setAutoShowOnMinimize: (value) => setMinimizeMirror(set, value),
    setShowOverlayOnMinimize: (value) => setMinimizeMirror(set, value),
    setAlwaysOnTop: (alwaysOnTop) => commitPatch(set, { alwaysOnTop }),
    // the overlay page gets it with the player state (useOverlaySync), not through electron
    setAutoShowOnBlur: (autoShowOnBlur) => commitPatch(set, { autoShowOnBlur }),
    setRememberPosition: (rememberPosition) =>
      commitPatch(set, { rememberPosition }),
    setCustomPosition: (pos) =>
      commitPatch(set, { customPosition: sanitizeCustomPosition(pos) }),
  };
}

export const useOverlaySettingsStore = create<OverlaySettingsState>()(
  persist(buildStoreState, {
    name: "air_overlay_settings_v1",
    storage: createJSONStorage(() => localStorage),
    onRehydrateStorage: () => (state) => migratePersisted(state),
  }),
);
