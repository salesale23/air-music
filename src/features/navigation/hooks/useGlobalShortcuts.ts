import { useEffect, useRef } from "react";
import {
  playerEngine,
  usePlayerStore,
  toVolumeGain,
  toVolumeLevel,
} from "@/features/player";
import {
  useShortcutsStore,
  matchesShortcut,
  stepVolumeLevel,
} from "@/features/shortcuts";
import {
  isBlockingOverlayOpen,
  isKeyHandledByFocusedControl,
  isTypingTarget,
} from "../utils/shortcutGuards";

const SEEK_STEP_MS = 5_000;
const DEFAULT_UNMUTE_LEVEL = 0.7;

const HELD_KEYS_ALLOWED = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export interface GlobalShortcutsOptions {
  enabled?: boolean;
  searchOpen: boolean;
  openSearch: () => void;
  closeSearch: () => void;
  rightPanelOpen: boolean;
  openRightPanel: () => void;
  closeRightPanel: () => void;
  fullscreenOpen: boolean;
  openFullscreen: () => void;
  closeFullscreen: () => void;
  onEscapeFallback?: () => boolean;
}

/** the page only receives shortcuts while its window is actually focused */
function pageHasFocus(): boolean {
  if (typeof document === "undefined") return true;
  if (typeof document.hasFocus !== "function") return true;
  if (process.env.NODE_ENV === "test") return true;
  return document.hasFocus();
}

function dismissLayer(event: KeyboardEvent, close: () => void): void {
  event.preventDefault();
  event.stopPropagation();
  close();
}

/** Escape peels one layer: search, then the right panel, then fullscreen, then the page's own fallback */
function unwindOnEscape(
  event: KeyboardEvent,
  opts: GlobalShortcutsOptions,
): void {
  if (isBlockingOverlayOpen()) return;
  if (opts.searchOpen) {
    dismissLayer(event, opts.closeSearch);
    return;
  }
  if (opts.rightPanelOpen) {
    dismissLayer(event, opts.closeRightPanel);
    return;
  }
  if (opts.fullscreenOpen) {
    dismissLayer(event, opts.closeFullscreen);
    return;
  }
  if (opts.onEscapeFallback?.()) {
    event.preventDefault();
    event.stopPropagation();
  }
}

function toggleFullscreenPlayer(opts: GlobalShortcutsOptions): void {
  if (opts.fullscreenOpen) {
    opts.closeFullscreen();
    return;
  }
  const { currentTrack, status } = usePlayerStore.getState();
  if (currentTrack !== null && status !== "idle") opts.openFullscreen();
}

/** mute at once; unmuting restores the last audible level */
function toggleMute(lastUnmutedLevel: { current: number }): void {
  const level = toVolumeLevel(usePlayerStore.getState().volume);
  if (level > 0) {
    lastUnmutedLevel.current = level;
    playerEngine.setVolume(0);
    return;
  }
  const restore = lastUnmutedLevel.current || DEFAULT_UNMUTE_LEVEL;
  playerEngine.setVolume(toVolumeGain(restore));
}

/** nudge the playhead by one seek step, never past the start or the end */
function seekByStep(forward: boolean): void {
  const { positionMs, durationMs } = usePlayerStore.getState();
  if (!forward) {
    playerEngine.seek(Math.max(0, positionMs - SEEK_STEP_MS));
    return;
  }
  const ceiling = durationMs > 0 ? durationMs : positionMs + SEEK_STEP_MS;
  playerEngine.seek(Math.min(ceiling, positionMs + SEEK_STEP_MS));
}

function adjustVolumeByStep(
  event: KeyboardEvent,
  direction: 1 | -1,
  lastUnmutedLevel: { current: number },
): void {
  event.preventDefault();
  const { volumeStep, volumeHoldRepeats } = useShortcutsStore.getState();
  if (event.repeat && !volumeHoldRepeats) return;
  const current = toVolumeLevel(usePlayerStore.getState().volume);
  const next = stepVolumeLevel(current, direction, volumeStep);
  playerEngine.setVolume(toVolumeGain(next));
  if (next > 0) lastUnmutedLevel.current = next;
}

/** runs the action when the event matches the binding, claiming the key press first */
function matchedAction(
  event: KeyboardEvent,
  binding: string,
  action: () => void,
): boolean {
  if (!matchesShortcut(event, binding)) return false;
  event.preventDefault();
  action();
  return true;
}

function runBoundShortcut(
  event: KeyboardEvent,
  opts: GlobalShortcutsOptions,
  lastUnmutedLevel: { current: number },
): void {
  const bindings = useShortcutsStore.getState().mainApp;
  const toggleQueue = () => {
    if (opts.rightPanelOpen) opts.closeRightPanel();
    else opts.openRightPanel();
  };

  const handled =
    matchedAction(event, bindings.playPause, () =>
      playerEngine.togglePlayPause(),
    ) ||
    matchedAction(
      event,
      bindings.nextTrack,
      () => void playerEngine.skipNext(),
    ) ||
    matchedAction(
      event,
      bindings.prevTrack,
      () => void playerEngine.skipPrevious(),
    ) ||
    matchedAction(event, bindings.toggleFullscreen, () =>
      toggleFullscreenPlayer(opts),
    ) ||
    matchedAction(event, bindings.toggleQueue, toggleQueue) ||
    matchedAction(event, bindings.toggleMute, () =>
      toggleMute(lastUnmutedLevel),
    ) ||
    matchedAction(event, bindings.search, opts.openSearch) ||
    matchedAction(event, bindings.seekBackward, () => seekByStep(false)) ||
    matchedAction(event, bindings.seekForward, () => seekByStep(true));
  if (handled) return;

  const direction: 1 | -1 | 0 = matchesShortcut(event, bindings.volumeUp)
    ? 1
    : matchesShortcut(event, bindings.volumeDown)
      ? -1
      : 0;
  if (direction !== 0) adjustVolumeByStep(event, direction, lastUnmutedLevel);
}

export function useGlobalShortcuts(options: GlobalShortcutsOptions): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const lastUnmutedLevelRef = useRef(DEFAULT_UNMUTE_LEVEL);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const opts = optionsRef.current;
      if (opts.enabled === false || event.defaultPrevented) return;
      if (useShortcutsStore.getState().isRecording) return;
      if (!pageHasFocus()) return;

      const { code } = event;
      if (event.repeat && !HELD_KEYS_ALLOWED.has(code)) return;

      if (code === "Escape" || event.key === "Escape") {
        unwindOnEscape(event, opts);
        return;
      }

      if (isTypingTarget(event.target)) return;
      if (isBlockingOverlayOpen()) return;
      if (isKeyHandledByFocusedControl(event.target, code)) return;

      runBoundShortcut(event, opts, lastUnmutedLevelRef);
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);
}
