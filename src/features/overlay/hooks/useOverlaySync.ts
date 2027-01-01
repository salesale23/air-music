import { useEffect, useMemo, useRef, useState } from "react";
import { playerEngine } from "@/features/player/engine/playerEngine";
import { usePlayerStore } from "@/features/player/store/playerStore";
import {
  stepVolumeGain,
  toVolumeGain,
  toVolumeLevel,
} from "@/features/player/engine/volume";
import { useIsTrackLiked, useToggleTrackLike } from "@/features/library/hooks";
import { useCoverSrc } from "@/features/covers";
import { getAuthSession } from "@/shared/api";
import { useAuthStore } from "@/features/auth/store/authStore";
import { showToast } from "@/shared/ui/Toast";
import { trackArtistNames } from "@/shared/lib/trackArtistNames";
import type { Track } from "@/shared/types";
import type {
  OverlayAction,
  OverlayStatePayload,
  OverlayTrackInfo,
} from "../contracts";
import { useOverlaySettingsStore } from "../store/overlaySettingsStore";
import { useShortcutsStore } from "@/features/shortcuts/store/shortcutsStore";
import { useLyricsStore } from "@/features/lyrics/store/lyricsStore";
import {
  accentTones,
  useAccentStore,
} from "@/features/settings/store/accentStore";
import { toOverlayLyrics } from "../lib/overlayLyrics";
import { useRomanizationStore } from "@/features/lyrics/store/romanizationStore";
import { createTranslatorSync, getStoredLocale } from "@/languages";

const PLAYING_RESYNC_DRIFT_MS = 1_500;
const PAUSED_RESYNC_DRIFT_MS = 250;
const DEFAULT_UNMUTE_LEVEL = 0.7;
const AUTH_CHANGED_EVENT = "auth:changed";
const AUTH_OK = "authenticated";
const PLAYING = "playing";

interface SentPosition {
  positionMs: number;
  at: number;
  rate: number;
  playing: boolean;
}

interface ActionContext {
  track: Track | null | undefined;
  toggleLike: ReturnType<typeof useToggleTrackLike>;
  lastUnmutedLevel: { current: number };
}

function translate(key: string): string {
  return createTranslatorSync(getStoredLocale())(key);
}

/** the player moved further than the overlay is allowed to drift: send it a fresh position */
function positionDrifted(positionMs: number, sent: SentPosition): boolean {
  const elapsedMs = Date.now() - sent.at;
  const expected = sent.playing
    ? sent.positionMs + elapsedMs * sent.rate
    : sent.positionMs;
  const allowedDrift = sent.playing
    ? PLAYING_RESYNC_DRIFT_MS
    : PAUSED_RESYNC_DRIFT_MS;
  return Math.abs(positionMs - expected) > allowedDrift;
}

/** seek from the current position, stopping at 0 and at the end (or at the target if the total is unknown) */
function seekRelative(deltaMs: number): void {
  const { positionMs, durationMs } = usePlayerStore.getState();
  const upperBound =
    durationMs > 0 ? durationMs : positionMs + Math.abs(deltaMs);
  const target = Math.min(upperBound, Math.max(0, positionMs + deltaMs));
  playerEngine.seek(target);
}

/** mute when there is sound; otherwise back to the last audible level, or the default one */
function toggleMute(volume: number, lastLevel: { current: number }): void {
  const level = toVolumeLevel(volume);
  if (level > 0) {
    lastLevel.current = level;
    playerEngine.setVolume(0);
    return;
  }
  playerEngine.setVolume(
    toVolumeGain(lastLevel.current || DEFAULT_UNMUTE_LEVEL),
  );
}

/** a like toggled from the global shortcut gets a toast, since the main window may be hidden */
function announceLike(track: Track, liked: boolean): void {
  const title = track.title || translate("common.song");
  const icon = liked ? ("checkmark" as const) : ("info" as const);
  const description = translate(
    liked ? "common.added_to_favorites" : "common.removed_from_favorites",
  );
  showToast(title, icon, { id: `like-toast-${track.id}`, description });
}

function likeFromOverlay(action: OverlayAction, ctx: ActionContext): void {
  const track = ctx.track;
  if (!track) return;
  const fromGlobal = Boolean(action.payload?.fromGlobalShortcut);
  ctx.toggleLike(track.id, {
    onSuccess: (liked) => {
      if (fromGlobal) announceLike(track, liked);
    },
  });
}

function changeVolume(directionType: "volumeUp" | "volumeDown"): void {
  const current = usePlayerStore.getState().volume;
  const { volumeStep } = useShortcutsStore.getState();
  const direction = directionType === "volumeUp" ? 1 : -1;
  playerEngine.setVolume(stepVolumeGain(current, direction, volumeStep));
}

type ActionHandler = (action: OverlayAction, ctx: ActionContext) => void;

const ACTION_HANDLERS = new Map<string, ActionHandler>([
  [
    "togglePlay",
    () => {
      void playerEngine.togglePlayPause();
    },
  ],
  [
    "play",
    () => {
      void playerEngine.resume();
    },
  ],
  [
    "pause",
    () => {
      playerEngine.pause();
    },
  ],
  [
    "next",
    () => {
      void playerEngine.skipNext();
    },
  ],
  [
    "prev",
    () => {
      void playerEngine.skipPrevious();
    },
  ],
  [
    "seek",
    (action) => {
      const position = action.payload?.positionMs;
      if (typeof position === "number") playerEngine.seek(position);
    },
  ],
  [
    "seekBy",
    (action) => {
      const delta = action.payload?.deltaMs;
      if (typeof delta === "number") seekRelative(delta);
    },
  ],
  [
    "toggleMute",
    (_action, ctx) => {
      toggleMute(usePlayerStore.getState().volume, ctx.lastUnmutedLevel);
    },
  ],
  [
    "like",
    (action, ctx) => {
      likeFromOverlay(action, ctx);
    },
  ],
  [
    "volumeUp",
    () => {
      changeVolume("volumeUp");
    },
  ],
  [
    "volumeDown",
    () => {
      changeVolume("volumeDown");
    },
  ],
  [
    "setVolume",
    (action) => {
      const level = action.payload?.volume;
      if (typeof level === "number") {
        playerEngine.setVolume(Math.min(1, Math.max(0, level)));
      }
    },
  ],
  ["focusMainWindow", () => {}],
]);

/** carries out one action sent by the overlay window (or a shortcut routed through it) */
function runOverlayAction(action: OverlayAction, ctx: ActionContext): void {
  ACTION_HANDLERS.get(action.type)?.(action, ctx);
}

/** the persisted overlay settings, in the shape the Electron overlay manager takes */
function pushOverlaySettings(): void {
  const {
    enabled,
    position,
    shortcut,
    autoShowOnMinimize,
    showOverlayOnMinimize,
    alwaysOnTop,
    autoShowOnBlur,
    rememberPosition,
  } = useOverlaySettingsStore.getState();
  window.airElectron?.updateOverlaySettings?.({
    rememberPosition,
    autoShowOnBlur,
    alwaysOnTop,
    showOverlayOnMinimize,
    autoShowOnMinimize,
    shortcut,
    position,
    enabled,
  });
}

function overlayTrackInfo(
  track: Track | null | undefined,
  artist: string,
  cover: string | null | undefined,
  fallbackDurationMs: number,
): OverlayTrackInfo | null {
  if (!track) return null;
  const coverSrc = cover || track.coverUrl;
  const album =
    typeof track.album === "string" ? track.album : track.album?.title;
  return {
    durationMs: track.durationMs || fallbackDurationMs,
    coverUrl: coverSrc,
    cover: coverSrc,
    album,
    artist,
    title: track.title,
    id: track.id,
  };
}

export function useOverlaySync() {
  const authStatus = useAuthStore((store) => store.status);
  const signedIn = authStatus === AUTH_OK || Boolean(getAuthSession());
  const status = usePlayerStore((store) => store.status);
  const currentTrack = usePlayerStore((store) => store.currentTrack);
  const durationMs = usePlayerStore((store) => store.durationMs);
  const volume = usePlayerStore((store) => store.volume);
  const playbackRate = usePlayerStore((store) => store.playbackRate);
  const effectiveCover = useCoverSrc(currentTrack?.coverUrl);
  const isLiked = useIsTrackLiked(currentTrack?.id);
  const toggleLike = useToggleTrackLike();
  // the current track's synced lyrics for the overlay's lyrics tray
  const syncedLines = useLyricsStore((store) => store.syncedLines);
  const romanizationEnabled = useRomanizationStore(
    (s) => s.romanizedLyricsEnabled,
  );
  const lyricsTrackId = useLyricsStore((store) => store.currentLyricsTrackId);
  const showLyrics = useOverlaySettingsStore((store) => store.showLyrics);
  const mascot = useOverlaySettingsStore((store) => store.mascot);
  const openMainOnDoubleClick = useOverlaySettingsStore(
    (s) => s.openMainOnDoubleClick,
  );
  const openMainOnClick = useOverlaySettingsStore(
    (store) => store.openMainOnClick,
  );
  const accentChoice = useAccentStore((store) => store.accent);
  const accent = accentTones(accentChoice, true).fill;
  const trackId = currentTrack?.id;
  const lyricsPayload = useMemo(() => {
    if (!showLyrics || !trackId || lyricsTrackId !== trackId) return null;
    const lines = romanizationEnabled
      ? syncedLines
      : syncedLines.map((line) => ({ ...line, romanization: undefined }));
    return toOverlayLyrics(trackId, lines);
  }, [showLyrics, trackId, lyricsTrackId, syncedLines, romanizationEnabled]);
  const lastSentRef = useRef<SentPosition | null>(null);
  const unmuteLevelRef = useRef(DEFAULT_UNMUTE_LEVEL);
  const [resyncTick, setResyncTick] = useState(0);

  // tell the Electron overlay manager whether there is a signed-in session
  useEffect(() => {
    window.airElectron?.setOverlayAuthenticated?.(signedIn);
    if (signedIn) return;
    window.airElectron?.closeOverlay?.();
  }, [signedIn]);

  // hand over the stored settings once on mount
  useEffect(() => {
    pushOverlaySettings();
  }, []);

  // logging out (or a cleared session) hides the overlay
  useEffect(() => {
    const onAuthChanged = () => {
      const authed = Boolean(getAuthSession());
      window.airElectron?.setOverlayAuthenticated?.(authed);
      if (authed) return;
      window.airElectron?.closeOverlay?.();
      window.airElectron?.sendOverlayAction?.({ type: "closeOverlay" });
    };
    window.addEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    return () => {
      window.removeEventListener(AUTH_CHANGED_EVENT, onAuthChanged);
    };
  }, []);

  // actions coming back from the overlay window
  useEffect(() => {
    const subscribe = window.airElectron?.onOverlayAction;
    if (!subscribe) return;
    const ctx: ActionContext = {
      track: currentTrack,
      toggleLike,
      lastUnmutedLevel: unmuteLevelRef,
    };
    return subscribe((action: OverlayAction) => {
      runOverlayAction(action, ctx);
    });
  }, [currentTrack, toggleLike]);

  // a seek while playing (or any jump while paused) looks like drift against what was last sent
  useEffect(() => {
    return usePlayerStore.subscribe((state, prev) => {
      if (state.positionMs === prev.positionMs) return;
      const sent = lastSentRef.current;
      if (!sent || !positionDrifted(state.positionMs, sent)) return;
      lastSentRef.current = null;
      setResyncTick((tick) => tick + 1);
    });
  }, []);

  // publish state on status, track, seek, speed, volume, likes and appearance changes only:
  // the position ticks many times a second and each message carries enough to extrapolate
  useEffect(() => {
    const publish = window.airElectron?.overlayUpdateState;
    if (!publish || !signedIn) return;

    const artistName = trackArtistNames(currentTrack);
    const positionMs = usePlayerStore.getState().positionMs;
    const positionAt = Date.now();
    const rate = playbackRate > 0 ? playbackRate : 1;

    const payload: OverlayStatePayload = {
      openMainOnDoubleClick,
      openMainOnClick,
      accent,
      mascot,
      lyrics: lyricsPayload,
      isLiked,
      volume,
      durationMs,
      playbackRate: rate,
      positionAt,
      positionMs,
      track: overlayTrackInfo(
        currentTrack,
        artistName,
        effectiveCover,
        durationMs,
      ),
      status,
    };

    lastSentRef.current = {
      positionMs,
      at: positionAt,
      rate,
      playing: status === PLAYING,
    };
    publish(payload);
  }, [
    signedIn,
    status,
    durationMs,
    volume,
    playbackRate,
    currentTrack,
    effectiveCover,
    isLiked,
    resyncTick,
    lyricsPayload,
    mascot,
    accent,
    openMainOnClick,
    openMainOnDoubleClick,
  ]);
}
