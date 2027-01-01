import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { playerEngine } from "@/features/player/engine/playerEngine";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { useLyricsStore } from "@/features/lyrics";
import { useIsTrackLiked, useToggleTrackLike } from "@/features/library/hooks";
import {
  isWindowVisible,
  onWindowVisibilityChange,
} from "@/shared/utils/windowVisibility";
import type { Track } from "@/shared/types";
import type {
  TouchBarAction,
  TouchBarActionPayload,
  TouchBarActionType,
  TouchBarActiveLine,
  TouchBarLabels,
  TouchBarStatePayload,
  TouchBarTrackInfo,
  TouchBarWordData,
} from "../contracts";
import { createTranslatorSync, getStoredLocale } from "@/languages";

const POLL_INTERVAL_MS = 500;
const EARLY_LEAD_MS = 600;
const INTRO_GAP_MIN_MS = 3000;
const MIN_LINE_MS = 800;
const FALLBACK_LINE_MS = 4000;
const TRAILING_WS = /\s$/;
const LEADING_WS = /^\s/;
const INNER_WS = /\s/;

type SyncedLine = ReturnType<
  typeof useLyricsStore.getState
>["syncedLines"][number];

/** Earliest position at which a line may take over from the previous one. */
function activationPoint(lines: SyncedLine[], index: number): number {
  const line = lines[index];
  const lead = line.timeMs - EARLY_LEAD_MS;
  if (index <= 0) return Math.max(0, lead);

  const words = lines[index - 1].words;
  const previousEnd =
    words && words.length > 0
      ? words[words.length - 1].endMs
      : lines[index - 1].timeMs;
  return Math.max(previousEnd, lead);
}

function activeLineAt(lines: SyncedLine[], positionMs: number): number {
  let active = -1;
  for (let index = 0; index < lines.length; index++) {
    if (activationPoint(lines, index) > positionMs) break;
    active = index;
  }
  return active;
}

function audioPositionMs(): number {
  const element =
    typeof document !== "undefined"
      ? (document.getElementById("air-audio") as HTMLAudioElement | null)
      : null;
  const usable =
    element !== null && !Number.isNaN(element.currentTime) && !element.seeking;
  if (usable) return Math.round(element.currentTime * 1000);
  return usePlayerStore.getState().positionMs;
}

function instrumentalLine(line: SyncedLine): boolean {
  if (line.isInstrumental) return true;
  const trimmed = line.text.trim();
  const wordless = !line.words || line.words.length === 0;
  return (trimmed === "" && wordless) || trimmed === "♪";
}

function extendLastWord(
  words: TouchBarWordData[],
  piece: string,
  endMs?: number,
): void {
  const tail = words[words.length - 1];
  tail.text += piece;
  if (endMs !== undefined) tail.endMs = Math.max(tail.endMs, endMs);
}

/** True when a word part is a continuation of the previous word with no gap between them. */
function continuesPrevious(
  words: TouchBarWordData[],
  rawText: string,
  lineText: string,
  cursor: number,
  foundAt: number,
): boolean {
  const tail = words[words.length - 1];
  if (!tail) return false;
  if (TRAILING_WS.test(tail.text) || LEADING_WS.test(rawText)) return false;
  if (foundAt < 0) return true;
  return !INNER_WS.test(lineText.slice(cursor, foundAt));
}

/** Merges word-level timing parts into display words, folding split syllables back together. */
function foldLineWords(line: SyncedLine): TouchBarWordData[] {
  const folded: TouchBarWordData[] = [];
  const parts = line.words;
  if (!parts || parts.length === 0) return folded;

  const lineText = line.text || "";
  let cursor = 0;

  for (const part of parts) {
    if (!part || !part.text) continue;

    if (part.text.trim().length === 0) {
      if (folded.length > 0) extendLastWord(folded, part.text);
      continue;
    }

    const clean = part.text.trim();
    const foundAt = lineText.indexOf(clean, cursor);
    const shouldJoin =
      folded.length > 0 &&
      continuesPrevious(folded, part.text, lineText, cursor, foundAt);
    if (foundAt >= 0) cursor = foundAt + clean.length;

    if (shouldJoin) {
      extendLastWord(folded, part.text, part.endMs);
    } else {
      folded.push({
        text: part.text,
        timeMs: part.timeMs,
        endMs: part.endMs,
      });
    }
  }
  return folded;
}

function trackSnapshot(track: Track | null): TouchBarTrackInfo | null {
  if (!track) return null;
  return {
    id: track.id,
    title: track.title,
    artist: track.artists || "",
    album: track.album?.title || "",
    cover: track.coverUrl,
    durationMs: track.durationMs,
  };
}

function currentLyricState(
  syncedLines: SyncedLine[],
  lineIndex: number,
  currentAudioMs: number,
): { activeLine: TouchBarActiveLine | null; nextLyricText: string } {
  if (syncedLines.length === 0) {
    return { activeLine: null, nextLyricText: "" };
  }

  if (lineIndex < 0) {
    const first = syncedLines[0];
    const inIntroGap =
      first.timeMs > INTRO_GAP_MIN_MS &&
      currentAudioMs < first.timeMs - EARLY_LEAD_MS;
    if (inIntroGap) {
      return {
        activeLine: {
          text: "",
          timeMs: 0,
          durationMs: first.timeMs,
          words: [],
          isInstrumental: true,
        },
        nextLyricText: first.text || "",
      };
    }
    return { activeLine: null, nextLyricText: first?.text || "" };
  }

  const line = syncedLines[lineIndex];
  const following = syncedLines[lineIndex + 1];
  const upcoming = syncedLines
    .slice(lineIndex + 1)
    .find((candidate) => Boolean(candidate.text && candidate.text.trim()));
  const gapLength = following
    ? Math.max(MIN_LINE_MS, following.timeMs - line.timeMs)
    : FALLBACK_LINE_MS;

  return {
    activeLine: {
      text: line.text,
      timeMs: line.timeMs,
      durationMs: line.durationMs || gapLength,
      words: foldLineWords(line),
      isInstrumental: instrumentalLine(line),
    },
    nextLyricText: upcoming?.text || "",
  };
}

function hasSyncTiming(syncedLines: SyncedLine[]): boolean {
  return syncedLines.some(
    (line) =>
      (line.timeMs ?? 0) > 0 ||
      Boolean((line.durationMs ?? 0) > 0 && line.isInstrumental),
  );
}

function touchBarLines(syncedLines: SyncedLine[]): TouchBarActiveLine[] {
  return syncedLines.map((line) => ({
    text: line.text,
    timeMs: line.timeMs,
    durationMs: line.durationMs,
    isInstrumental: instrumentalLine(line),
    words: line.words?.map((word) => ({
      text: word.text,
      timeMs: word.timeMs,
      endMs: word.endMs,
    })),
  }));
}

function loadLabels(): TouchBarLabels {
  const translate = createTranslatorSync(getStoredLocale());
  return {
    previous: translate("thumbar.previous"),
    next: translate("thumbar.next"),
    play: translate("thumbar.play"),
    pause: translate("thumbar.pause"),
    openAir: translate("tray.open_air"),
    quitAir: translate("tray.quit_air"),
  };
}

type ActionHandler = (payload: TouchBarActionPayload | undefined) => void;

export function useTouchBarSync() {
  const navigate = useNavigate();
  const location = useLocation();
  const isMac = window.airElectron?.platform === "darwin";
  const playbackStatus = usePlayerStore((s) => s.status);
  const currentTrack = usePlayerStore((s) => s.currentTrack);
  const trackDurationMs = usePlayerStore((s) => s.durationMs);
  const volumeLevel = usePlayerStore((s) => s.volume);
  const shuffleOn = usePlayerStore((s) => s.shuffle);
  const repeatMode = usePlayerStore((s) => s.repeat);
  const fullscreenOn = usePlayerStore((s) => s.fullscreen);
  const syncedLines = useLyricsStore((s) => s.syncedLines);
  const lyricOffsetMs = useLyricsStore((s) => s.offsetMs);
  const liked = useIsTrackLiked(currentTrack?.id);
  const toggleLike = useToggleTrackLike();
  const lastFingerprintRef = useRef<string>("");
  const lastLinesRef = useRef<SyncedLine[] | null>(null);
  const [resyncTick, setResyncTick] = useState(0);
  const [lineCursor, setLineCursor] = useState(-1);

  // A fresh renderer window asks for the full state again.
  useEffect(() => {
    if (!window.airElectron?.onTouchBarRequestSync) return;
    return window.airElectron.onTouchBarRequestSync(() => {
      lastFingerprintRef.current = "";
      lastLinesRef.current = null;
      setResyncTick((tick) => tick + 1);
    });
  }, []);

  useEffect(() => {
    const bridge = window.airElectron;
    if (!bridge?.onTouchBarAction) return;

    const seekTo = (payload: TouchBarActionPayload | undefined) => {
      if (typeof payload?.positionMs !== "number") return;
      const targetMs = payload.positionMs;
      playerEngine.seek(targetMs);
      const lyrics = useLyricsStore.getState();
      if (!lyrics.syncedLines || lyrics.syncedLines.length === 0) return;
      const found = activeLineAt(lyrics.syncedLines, targetMs);
      lyrics.setActiveLineIndex(found >= 0 ? found : null);
      setLineCursor(found);
    };

    const flipFullscreen = () => {
      const onPlayerRoute = location.pathname === "/player";
      const fullscreenNow =
        usePlayerStore.getState().fullscreen || onPlayerRoute;
      if (!fullscreenNow) {
        usePlayerStore.getState().setFullscreen(true);
      } else if (onPlayerRoute) {
        navigate(-1);
      } else {
        usePlayerStore.getState().setFullscreen(false);
      }
    };

    const handlers: Array<[TouchBarActionType, ActionHandler]> = [
      ["togglePlay", () => void playerEngine.togglePlayPause()],
      ["play", () => void playerEngine.resume()],
      ["pause", () => playerEngine.pause()],
      ["next", () => void playerEngine.skipNext(true)],
      ["prev", () => void playerEngine.skipPrevious()],
      ["seek", seekTo],
      [
        "volume",
        (payload) => {
          if (typeof payload?.volume === "number") {
            playerEngine.setVolume(payload.volume);
          }
        },
      ],
      [
        "toggleShuffle",
        () => playerEngine.setShuffle(!playerEngine.getSnapshot().shuffle),
      ],
      ["toggleFullscreen", flipFullscreen],
      [
        "adjustOffset",
        (payload) => {
          if (typeof payload?.deltaMs === "number") {
            useLyricsStore.getState().adjustOffset(payload.deltaMs);
          }
        },
      ],
      [
        "like",
        () => {
          if (currentTrack) toggleLike(currentTrack.id);
        },
      ],
      [
        "navigate",
        (payload) => {
          if (payload?.route) navigate(payload.route);
        },
      ],
    ];

    const handleAction = (action: TouchBarAction) => {
      const payload = action.payload;
      const entry = handlers.find(([type]) => type === action.type);
      entry?.[1](payload);
    };

    return bridge.onTouchBarAction(handleAction);
  }, [currentTrack, toggleLike, navigate, location.pathname]);

  // Follows the active lyric line on the Touch Bar while audio is playing.
  useEffect(() => {
    if (!isMac || syncedLines.length === 0) {
      setLineCursor(-1);
      return;
    }

    const refreshActive = () => {
      if (!isWindowVisible()) return;
      setLineCursor(activeLineAt(syncedLines, audioPositionMs()));
    };

    refreshActive();
    if (playbackStatus !== "playing") return;

    const timer = setInterval(refreshActive, POLL_INTERVAL_MS);
    const stopVisibilityWatch = onWindowVisibilityChange((visible) => {
      if (visible) refreshActive();
    });
    return () => {
      clearInterval(timer);
      stopVisibilityWatch();
    };
  }, [isMac, playbackStatus, syncedLines]);

  // Windows thumbar / taskbar controls only need status, track and labels.
  useEffect(() => {
    if (isMac || !window.airElectron?.touchbarUpdateState) return;
    const track = trackSnapshot(currentTrack);
    const labels = loadLabels();
    const fingerprint = JSON.stringify([playbackStatus, track, labels]);
    if (fingerprint === lastFingerprintRef.current) return;
    lastFingerprintRef.current = fingerprint;
    window.airElectron.touchbarUpdateState({
      status: playbackStatus,
      track,
      labels,
    });
  }, [isMac, playbackStatus, currentTrack, resyncTick]);

  // macOS Touch Bar receives the richer payload including lyric lines.
  useEffect(() => {
    if (!isMac || !window.airElectron?.touchbarUpdateState) return;

    const currentAudioMs = audioPositionMs();
    const lineIndex = lineCursor < syncedLines.length ? lineCursor : -1;
    const { activeLine, nextLyricText } = currentLyricState(
      syncedLines,
      lineIndex,
      currentAudioMs,
    );
    const timedLyrics = hasSyncTiming(syncedLines);
    const payload: TouchBarStatePayload = {
      status: playbackStatus,
      track: trackSnapshot(currentTrack),
      positionMs: currentAudioMs,
      durationMs: trackDurationMs || currentTrack?.durationMs || 0,
      volume: volumeLevel,
      isLiked: liked,
      shuffle: shuffleOn,
      repeat: repeatMode,
      activeLine: timedLyrics ? activeLine : null,
      activeLyricText: timedLyrics ? activeLine?.text || "" : "",
      nextLyricText: timedLyrics ? nextLyricText : "",
      offsetMs: lyricOffsetMs,
      currentRoute: location.pathname,
      isFullscreen: location.pathname === "/player" || Boolean(fullscreenOn),
      hasSyncedLyrics: timedLyrics,
      activeIndex: lineIndex,
    };

    const fingerprint = JSON.stringify([
      payload.status,
      payload.track?.id,
      payload.durationMs,
      Math.round(payload.volume * 100),
      payload.isLiked,
      payload.shuffle,
      payload.repeat,
      payload.activeLyricText,
      lineIndex,
      lyricOffsetMs,
      payload.isFullscreen,
      payload.hasSyncedLyrics,
      payload.currentRoute,
    ]);

    const linesChanged = lastLinesRef.current !== syncedLines;
    if (fingerprint === lastFingerprintRef.current && !linesChanged) return;
    lastFingerprintRef.current = fingerprint;

    if (linesChanged) {
      lastLinesRef.current = syncedLines;
      payload.syncedLines = timedLyrics ? touchBarLines(syncedLines) : [];
    }

    window.airElectron.touchbarUpdateState(payload);
  }, [
    isMac,
    playbackStatus,
    trackDurationMs,
    volumeLevel,
    shuffleOn,
    repeatMode,
    fullscreenOn,
    currentTrack,
    liked,
    syncedLines,
    lyricOffsetMs,
    lineCursor,
    location.pathname,
    resyncTick,
  ]);
}
