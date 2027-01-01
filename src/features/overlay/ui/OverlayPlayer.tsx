import {
  useEffect as useEff,
  useState as useS,
  useRef as useBox,
  useCallback as useCb,
} from "react";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import {
  SkipNext as ForwardSkip,
  SkipPrevious as BackSkip,
} from "@solar-icons/react";
import * as morph from "@/features/player/ui/morphPlayerIcons";
import {
  HeartFill as FilledHeart,
  HeartLine as OutlinedHeart,
} from "@mingcute/react";
import * as xfade from "@/features/player/ui/CrossfadeCover";

const FadingCover = xfade.CrossfadeCover;
const TITLE_TWEEN = xfade.TEXT_SWAP;
const TRACK_CURVE = xfade.TRACK_SWAP_EASE;
import { ScrollableText as ScrollingLabel } from "@/shared/ui/ScrollableText";
import { useDisableButtonFocus as useNoButtonFocus } from "@/features/navigation/hooks/useDisableButtonFocus";
import type {
  OverlayAction as OverlayCommand,
  OverlayStatePayload as OverlaySnapshot,
} from "../contracts";
import * as lyricMath from "../lib/overlayLyrics";
import { OverlayLyricsTray as LyricsTray } from "./OverlayLyricsTray";
import {
  useShortcutsStore as useShortcutPrefs,
  matchesShortcut as shortcutFires,
} from "@/features/shortcuts";
import { isLocalTrackId as isLocalId } from "@/shared/media/local/localTrackIds";
import { useTranslation as useTr } from "@/languages";
import { useLowQualityMode as useLowQuality } from "@/shared/lib/lowQuality";

// prettier-ignore
type SampledFields = Pick<OverlaySnapshot, "status" | "positionMs" | "positionAt" | "playbackRate">;

function projectedPos(sample: SampledFields): number {
  const { status, positionMs, positionAt, playbackRate } = sample;
  const clockRuns = status === "playing" && typeof positionAt === "number";
  if (!clockRuns) {
    return positionMs;
  }
  const speed = playbackRate && playbackRate > 0 ? playbackRate : 1;
  return positionMs + Math.max(0, Date.now() - positionAt) * speed;
}

const CARD_TWEEN = {
  duration: 0.08,
  ease: [0.16, 1, 0.3, 1],
} as const;

// the four icon buttons (like, previous, play, next) share one box and one glyph size
const STEP_BTN =
  "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-lg border-0 bg-transparent p-0 outline-none cursor-pointer transition-[color,transform] duration-150 active:scale-90";
const GLYPH_PX = 18;
// the blurred backdrop changes on a slower clock than the cover tile and spans the card
const BACKDROP_TWEEN = { duration: 0.7, ease: TRACK_CURVE };
// wheel scrubbing: one mouse notch is 5 seconds, the seek fires after this rest
const WHEEL_STEP_MS = 50;
const WHEEL_IDLE_MS = 220;
// On Windows the system treats an app-region drag zone as window frame (wheel and hover
// over it never reach the page) and WebKitGTK has no app-region at all, so on both the
// card is a plain element that asks the main process to start a native move drag.
const PLATFORM = window.airElectron?.platform;
const WINDOW_DRAG_BY_POINTER = PLATFORM === "win32" || PLATFORM === "linux";

const EMPTY_SNAPSHOT: OverlaySnapshot = {
  status: "idle",
  track: null,
  positionMs: 0,
  durationMs: 0,
  volume: 1,
  isLiked: false,
};

const FILL_TINT = "rgba(255, 255, 255, 0.08)";
const NO_DRAG_STYLE = { WebkitAppRegion: "no-drag" } as React.CSSProperties;
const DRAG_STYLE = { WebkitAppRegion: "drag" } as React.CSSProperties;
const BACKDROP_STAGE =
  "pointer-events-none absolute inset-0 z-0 overflow-hidden";
const BACKDROP_FRAME = "absolute -inset-[48px]";
const BACKDROP_IMAGE = "object-cover blur-[22px] saturate-[1.3] select-none";
const BACKDROP_SHADE = "absolute inset-0 bg-black/45";
const FILL_BAR =
  "pointer-events-none absolute inset-y-0 left-0 z-[1] rounded-none";
const ART_TILE =
  "relative h-[38px] w-[38px] shrink-0 overflow-hidden rounded-[10px] bg-[#16161a]";
const ART_IMAGE = "object-cover pointer-events-none select-none";
const ART_PLACEHOLDER =
  "flex h-full w-full items-center justify-center text-[11px] text-white/30 select-none";
const TITLE_CELL =
  "grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] overflow-hidden";
const TITLE_SLIDE =
  "col-start-1 row-start-1 flex min-w-0 flex-col justify-center";
const TITLE_TEXT =
  "text-body font-normal leading-[16px] text-white tracking-tight";
const ARTIST_TEXT =
  "mt-[1px] text-[11px] font-light leading-[14px] text-white/50";
const BUTTON_ROW = "flex items-center gap-[2px] shrink-0 pl-1";
const ROOT_BOX =
  "relative flex h-screen w-screen select-none flex-col justify-start bg-transparent antialiased overflow-hidden font-sans p-1 m-0 border-0";
const CARD_BOX =
  "relative z-10 flex w-full shrink-0 cursor-pointer flex-col overflow-hidden rounded-[16px] bg-[#0d0d10]";
const CARD_ROW =
  "relative z-[2] flex h-full w-full items-center justify-between pl-[5px] pr-[10px]";
const CARD_INFO =
  "flex min-w-0 flex-1 items-center gap-[10px] overflow-hidden cursor-default pr-2";

/**
 * One of the card's icon buttons (like, previous, play, next): never takes focus,
 * swallows the mouse-down so the card's drag handler does not see it, and keeps
 * its click from reaching the card (which would restore the main window).
 */
function GlyphButton({
  label,
  className: extraClass,
  style,
  onClick: handleClick,
  children,
}: {
  label: string;
  className: string;
  style?: React.CSSProperties;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const eatMouseDown = (ev: React.MouseEvent) => {
    ev.preventDefault();
    ev.stopPropagation();
  };
  return (
    <button
      aria-label={label}
      style={style}
      className={extraClass}
      onClick={(ev) => {
        ev.stopPropagation();
        handleClick();
      }}
      onMouseDown={eatMouseDown}
      tabIndex={-1}
      type="button"
    >
      {children}
    </button>
  );
}

function BlurLayer({ artSrc }: { artSrc: string }) {
  return (
    <div className={BACKDROP_STAGE}>
      {/* blurring fades the outer edges of the image; drawn 48px beyond the card on all
          sides, those see-through edges get clipped and every layer stays opaque, so
          stacked layers match the single one left after the crossfade (no dark end) */}
      <div className={BACKDROP_FRAME}>
        <FadingCover
          imageClassName={BACKDROP_IMAGE}
          transition={BACKDROP_TWEEN}
          placeholder={false}
          unoptimized
          sizes="96px"
          url={artSrc}
        />
      </div>
      <div className={BACKDROP_SHADE} />
    </div>
  );
}

function ProgressFill({
  ratio,
  lowQuality: lightMode,
  scrubbing,
}: {
  ratio: number;
  lowQuality: boolean;
  scrubbing: boolean;
}) {
  return (
    <div
      style={{
        backgroundColor: FILL_TINT,
        width: `${ratio * 100}%`,
        // one-second steps ease in as in the mini player (600 ms); wheel steps move faster
        transition: lightMode
          ? "none"
          : `width ${scrubbing ? 200 : 600}ms cubic-bezier(0.22, 1, 0.36, 1)`,
      }}
      className={FILL_BAR}
    />
  );
}

function ArtTile({ artSrc }: { artSrc: string }) {
  return (
    <div className={ART_TILE}>
      {/* mirrors the crossfade used for the mini player cover */}
      {artSrc ? (
        <FadingCover
          imageClassName={ART_IMAGE}
          placeholder={false}
          unoptimized
          sizes="38px"
          url={artSrc}
        />
      ) : (
        <div className={ART_PLACEHOLDER}>♪</div>
      )}
    </div>
  );
}

function TrackCaption({
  trackKey: itemKey,
  title: songTitle,
  artist: artistName,
  isParentHovered: parentHovered,
}: {
  trackKey: string;
  title: string;
  artist: string;
  isParentHovered: boolean;
}) {
  return (
    <div className={TITLE_CELL}>
      <Presence initial={false}>
        <M.div
          transition={TITLE_TWEEN}
          exit={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          initial={{ opacity: 0, y: 4 }}
          className={TITLE_SLIDE}
          key={itemKey}
        >
          <ScrollingLabel
            className={TITLE_TEXT}
            isParentHovered={parentHovered}
            text={songTitle}
          />
          <ScrollingLabel
            className={ARTIST_TEXT}
            isParentHovered={parentHovered}
            text={artistName}
          />
        </M.div>
      </Presence>
    </div>
  );
}

interface PlaybackButtonsProps {
  liked: boolean;
  accent?: string;
  hideLike: boolean;
  likeLabel: string;
  previousLabel: string;
  playLabel: string;
  nextLabel: string;
  playingNow: boolean;
  onAction: (action: OverlayCommand) => void;
}

function PlaybackButtons({
  liked,
  accent,
  hideLike,
  likeLabel,
  previousLabel,
  playLabel,
  nextLabel,
  playingNow: isPlaying,
  onAction: send,
}: PlaybackButtonsProps) {
  const softButton = `${STEP_BTN} text-white/70 hover:text-white`;
  const playShift = `flex items-center justify-center transition-transform ${
    isPlaying ? "" : "translate-x-[1px]"
  }`;
  return (
    <div
      onMouseDown={(event) => event.stopPropagation()}
      style={NO_DRAG_STYLE}
      className={BUTTON_ROW}
    >
      {!hideLike && (
        <GlyphButton
          style={liked && accent ? { color: accent } : undefined}
          className={`${STEP_BTN} ${
            liked ? "text-accent-brand" : "text-white/70 hover:text-white"
          }`}
          onClick={() => send({ type: "like" })}
          label={likeLabel}
        >
          {liked ? (
            <FilledHeart size={GLYPH_PX} />
          ) : (
            <OutlinedHeart size={GLYPH_PX} />
          )}
        </GlyphButton>
      )}

      <GlyphButton
        className={softButton}
        onClick={() => send({ type: "prev" })}
        label={previousLabel}
      >
        <BackSkip weight="Bold" size={GLYPH_PX} />
      </GlyphButton>

      <GlyphButton
        className={`${STEP_BTN} text-white`}
        onClick={() => send({ type: "togglePlay" })}
        label={playLabel}
      >
        <span className={playShift}>
          <morph.PlayerMorphIcon
            size={GLYPH_PX + 2}
            icon={isPlaying ? morph.ICON_PAUSE : morph.ICON_PLAY}
          />
        </span>
      </GlyphButton>

      <GlyphButton
        className={softButton}
        onClick={() => send({ type: "next" })}
        label={nextLabel}
      >
        <ForwardSkip weight="Bold" size={GLYPH_PX} />
      </GlyphButton>
    </div>
  );
}

interface KeyContext {
  totalMs: number;
  exactPosMs: () => number;
  trackId: string | undefined;
  send: (action: OverlayCommand) => void;
}

function handleMiniKey(event: KeyboardEvent, ctx: KeyContext): void {
  if (event.defaultPrevented) return;
  const { totalMs, exactPosMs: exactPosition, trackId, send } = ctx;
  const { miniplayer, volumeHoldRepeats } = useShortcutPrefs.getState();

  if (shortcutFires(event, miniplayer.volumeUp)) {
    event.preventDefault();
    if (event.repeat && !volumeHoldRepeats) return;
    send({ type: "volumeUp" });
    return;
  }
  if (shortcutFires(event, miniplayer.volumeDown)) {
    event.preventDefault();
    if (event.repeat && !volumeHoldRepeats) return;
    send({ type: "volumeDown" });
    return;
  }
  if (shortcutFires(event, miniplayer.focusMainWindow)) {
    event.preventDefault();
    send({ type: "focusMainWindow" });
    return;
  }
  if (shortcutFires(event, miniplayer.playPause)) {
    event.preventDefault();
    send({ type: "togglePlay" });
    return;
  }
  if (shortcutFires(event, miniplayer.seekBackward)) {
    event.preventDefault();
    send({
      type: "seek",
      payload: { positionMs: Math.max(0, exactPosition() - 5000) },
    });
    return;
  }
  if (shortcutFires(event, miniplayer.seekForward)) {
    event.preventDefault();
    send({
      type: "seek",
      payload: { positionMs: Math.min(totalMs, exactPosition() + 5000) },
    });
    return;
  }
  if (shortcutFires(event, miniplayer.likeTrack)) {
    event.preventDefault();
    if (!isLocalId(trackId)) send({ type: "like" });
    return;
  }
  if (shortcutFires(event, miniplayer.prevTrack)) {
    event.preventDefault();
    send({ type: "prev" });
    return;
  }
  if (shortcutFires(event, miniplayer.nextTrack)) {
    event.preventDefault();
    send({ type: "next" });
  }
}

export const OverlayPlayer = () => {
  const { t: tr } = useTr();
  const lowQuality = useLowQuality();
  useNoButtonFocus();

  const [view, setView] = useS<OverlaySnapshot>(EMPTY_SNAPSHOT);
  const [infoHovered, setInfoHovered] = useS(false);
  const [visible, setVisible] = useS(true);
  const overlayHasVisibility = () =>
    Boolean(window.airElectron?.onOverlayVisibility);
  const [shown, setShown] = useS(() => !overlayHasVisibility());

  const anchorPos = useBox(view.positionMs);
  const anchorTime = useBox(performance.now());
  const [framePosMs, setFramePosMs] = useS(view.positionMs);
  const lastTrackId = useBox<string | null>(null);

  const loadInitial = useCb(() => {
    window.airElectron?.getOverlayInitialState?.().then((snap) => {
      if (!snap) return;
      const pos = projectedPos(snap);
      anchorPos.current = pos;
      anchorTime.current = performance.now();
      setFramePosMs(pos);
      setView(snap);
      // the window can be revealed before this page starts listening (slow first load);
      // without this the timeline would sit still until the next show
      if (typeof snap.visible === "boolean") {
        setVisible(snap.visible);
        setShown(snap.visible);
      }
    });
  }, []);

  useEff(() => {
    loadInitial();
    const subscribe = window.airElectron?.onOverlayState;
    if (!subscribe) return;
    return subscribe((nextState) => {
      setView(nextState);
    });
  }, [loadInitial]);

  useEff(() => {
    const ping = setTimeout(() => window.airElectron?.overlayReady?.(), 0);
    return () => clearTimeout(ping);
  }, []);

  useEff(() => {
    const subscribe = window.airElectron?.onOverlayVisibility;
    if (!subscribe) return;
    return subscribe((nextVisible) => {
      setVisible(nextVisible);
      setShown(nextVisible);
      if (nextVisible) loadInitial();
    });
  }, [loadInitial]);

  const sendAction = useCb((cmd: OverlayCommand) => {
    window.airElectron?.sendOverlayAction?.(cmd);
  }, []);

  const playingNow = view.status === "playing";
  const rate =
    view.playbackRate && view.playbackRate > 0 ? view.playbackRate : 1;
  const totalMs = Math.max(1, view.durationMs || view.track?.durationMs || 1);

  const framePosRef = useBox(framePosMs);
  useEff(() => {
    framePosRef.current = framePosMs;
  }, [framePosMs]);

  const {
    status: viewStatus,
    positionMs: viewPosMs,
    positionAt: viewPosAt,
    playbackRate: viewRate,
  } = view;
  const activeTrackId = view.track?.id;

  useEff(() => {
    const syncedPos = projectedPos({
      playbackRate: viewRate,
      positionAt: viewPosAt,
      positionMs: viewPosMs,
      status: viewStatus,
    });
    const placeAt = (pos: number) => {
      setFramePosMs(pos);
      anchorPos.current = pos;
      anchorTime.current = performance.now();
    };
    if (activeTrackId !== lastTrackId.current) {
      lastTrackId.current = activeTrackId ?? null;
      placeAt(syncedPos);
      return;
    }
    if (viewStatus === "paused") {
      placeAt(syncedPos > 0 ? syncedPos : framePosRef.current);
      return;
    }
    if (syncedPos > 0 || framePosRef.current === 0) {
      placeAt(syncedPos);
    }
  }, [viewPosMs, viewPosAt, viewStatus, viewRate, activeTrackId]);

  // synced lyrics for this track (line or word level) plus the current line and word
  const lyrics =
    view.lyrics && view.lyrics.trackId === activeTrackId ? view.lyrics : null;
  const lyricsRef = useBox(lyrics);
  lyricsRef.current = lyrics;
  const [cursor, setCursor] = useS<lyricMath.LyricCursor>({
    line: -1,
    word: -1,
  });
  // triggers a render only when the line or the word moves
  const followLyrics = useCb((positionMs: number) => {
    setCursor((prev) => {
      const next = lyricMath.lyricCursor(lyricsRef.current, positionMs);
      return lyricMath.sameCursor(prev, next) ? prev : next;
    });
  }, []);

  useEff(() => {
    if (!playingNow || !shown) return;
    let rafId = 0;
    const step = () => {
      const elapsed = performance.now() - anchorTime.current;
      const nowPos = Math.min(totalMs, anchorPos.current + elapsed * rate);
      // lyrics track every frame, since words are short
      followLyrics(nowPos);
      // as in the mini player, the timeline advances once per second and the fill eases
      // each step; within a second the view holds and no render happens
      setFramePosMs((prev) =>
        Math.floor(prev / 1000) === Math.floor(nowPos / 1000) ? prev : nowPos,
      );
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      const elapsed = performance.now() - anchorTime.current;
      anchorPos.current = Math.min(totalMs, anchorPos.current + elapsed * rate);
      anchorTime.current = performance.now();
    };
  }, [playingNow, shown, totalMs, rate, followLyrics]);

  const artSrc = view.track?.coverUrl || view.track?.cover || "";
  // the displayed position steps once a second; seeks begin at the exact spot
  const exactPosMs = useCb(
    () =>
      Math.min(
        totalMs,
        anchorPos.current +
          (playingNow ? (performance.now() - anchorTime.current) * rate : 0),
      ),
    [totalMs, playingNow, rate],
  );
  const displayPosMs = framePosMs;

  // a wheel over the card scrubs the timeline: the fill tracks it immediately (the width
  // transition smooths steps) and the seek is sent when the wheel comes to rest
  const [scrubTargetMs, setScrubMs] = useS<number | null>(null);
  const scrubPosRef = useBox<number | null>(null);
  const settleTimerRef = useBox<ReturnType<typeof setTimeout> | null>(null);
  const cancelSettle = useCb(() => {
    if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
  }, []);
  useEff(() => cancelSettle, [cancelSettle]);
  // switching tracks discards a scrub that started on the previous one
  useEff(() => {
    cancelSettle();
    scrubPosRef.current = null;
    setScrubMs(null);
  }, [activeTrackId, cancelSettle]);

  const handleWheel = (ev: React.WheelEvent) => {
    if (!view.track) return;
    // wheel up or right moves forward; a mouse notch (100px) is 5 seconds
    const delta =
      Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : -ev.deltaY;
    if (delta === 0) return;
    const from = scrubPosRef.current ?? exactPosMs();
    const next = Math.min(totalMs, Math.max(0, from + delta * WHEEL_STEP_MS));
    scrubPosRef.current = next;
    setScrubMs(next);
    cancelSettle();
    settleTimerRef.current = setTimeout(() => {
      settleTimerRef.current = null;
      const target = scrubPosRef.current;
      scrubPosRef.current = null;
      if (target === null) return;
      sendAction({ type: "seek", payload: { positionMs: target } });
      // continue from the new spot at once rather than awaiting the main window reply
      anchorPos.current = target;
      anchorTime.current = performance.now();
      setFramePosMs(target);
      setScrubMs(null);
    }, WHEEL_IDLE_MS);
  };

  // lyric line outside the frame loop: when paused, after a seek, during scrub, on new lyrics
  useEff(() => {
    followLyrics(scrubTargetMs ?? exactPosMs());
  }, [scrubTargetMs, framePosMs, lyrics, exactPosMs, followLyrics]);

  // the tray shows while the card has lyrics; the window grows before it slides out and
  // shrinks again after it slides back (via the tray onClosed callback)
  const trayOpen = Boolean(lyrics) && visible;
  useEff(() => {
    if (trayOpen) sendAction({ type: "lyricsTray", payload: { open: true } });
  }, [trayOpen, sendAction]);
  const handleTrayClosed = useCb(() => {
    sendAction({ type: "lyricsTray", payload: { open: false } });
  }, [sendAction]);

  // whole seconds while playing (like the mini TimelineSlider), exact position while scrubbing
  const progressPosMs = scrubTargetMs ?? Math.floor(displayPosMs / 1000) * 1000;
  const progressFraction = Math.min(1, Math.max(0, progressPosMs / totalMs));

  // miniplayer keyboard shortcuts
  useEff(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      handleMiniKey(event, {
        totalMs,
        exactPosMs,
        trackId: activeTrackId,
        send: sendAction,
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [totalMs, exactPosMs, sendAction, activeTrackId]);

  // dragging via the card on Windows: the main process follows the cursor while the
  // button is held (see WINDOW_DRAG_BY_POINTER)
  const dragOnRef = useBox(false);
  const dragOriginRef = useBox<{ x: number; y: number } | null>(null);
  const dragMovedRef = useBox(false);
  const skipClickRef = useBox(false);
  const stopDrag = useCb(() => {
    dragOriginRef.current = null;
    if (dragMovedRef.current) {
      // a genuine drag happened, so the click that follows must not restore or close
      skipClickRef.current = true;
      dragMovedRef.current = false;
    }
    if (!dragOnRef.current) return;
    dragOnRef.current = false;
    sendAction({ type: "dragEnd" });
  }, [sendAction]);
  useEff(() => {
    window.addEventListener("blur", stopDrag);
    return () => {
      window.removeEventListener("blur", stopDrag);
      stopDrag();
    };
  }, [stopDrag]);

  const handlePointerDown = (ev: React.PointerEvent<HTMLDivElement>) => {
    // primary button only (button 0); right and middle never begin a drag, so
    // a right-click hides through onContextMenu instead
    if (ev.button !== 0) return;
    if ((ev.target as Element).closest("button")) return;
    if (!WINDOW_DRAG_BY_POINTER) return;
    try {
      ev.currentTarget.setPointerCapture(ev.pointerId);
    } catch {}
    // no drag yet, since a plain click has to reach onClick (restore); the main
    // process begins moving the window only once the pointer clearly moved, so
    // an immediate click is never eaten by a dragStart
    dragOriginRef.current = { x: ev.clientX, y: ev.clientY };
    dragMovedRef.current = false;
    dragOnRef.current = true;
  };

  const handlePointerMove = (ev: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!dragOnRef.current || dragMovedRef.current || !origin) return;
    const dx = ev.clientX - origin.x;
    const dy = ev.clientY - origin.y;
    if (dx * dx + dy * dy < 36) return; // about 6px of travel
    dragMovedRef.current = true;
    sendAction({ type: "dragStart" });
  };

  const clickOpensMain =
    view.openMainOnClick !== false && view.openMainOnDoubleClick !== false;

  const isControlTarget = (ev: React.MouseEvent<HTMLDivElement>) =>
    (ev.target as Element).closest("button") !== null;

  const handleCardClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    // only a primary click restores; a click synthesized after a real drag is ignored
    if ((ev as React.MouseEvent).button !== 0) return;
    if (skipClickRef.current) {
      skipClickRef.current = false;
      return;
    }
    if (!clickOpensMain) return;
    if (isControlTarget(ev)) return;
    // a single click anywhere on the card except the playback buttons restores the window
    sendAction({ type: "focusMainWindow" });
  };

  const handleCardDoubleClick = (ev: React.MouseEvent<HTMLDivElement>) => {
    if (!clickOpensMain) return;
    if (isControlTarget(ev)) return;
    sendAction({ type: "focusMainWindow" });
  };

  const handleCardContextMenu = (ev: React.MouseEvent<HTMLDivElement>) => {
    ev.preventDefault();
    ev.stopPropagation();
    // a right-click hides the overlay; the native menu built in the main process
    // has the same Hide and Open Air entries (overlay.ts context-menu handler)
    sendAction({ type: "closeOverlay" });
  };

  return (
    <div
      style={WINDOW_DRAG_BY_POINTER ? undefined : DRAG_STYLE}
      className={ROOT_BOX}
    >
      {/* ── Main Overlay Card ── */}
      <M.div
        style={{
          height: "48px",
          willChange: "transform, opacity",
          transformOrigin: "center center",
        }}
        className={CARD_BOX}
        title={tr("overlay.open_air_hint")}
        aria-label={tr("overlay.open_air")}
        role="button"
        onLostPointerCapture={stopDrag}
        onPointerCancel={stopDrag}
        onPointerUp={stopDrag}
        onPointerMove={handlePointerMove}
        onContextMenu={handleCardContextMenu}
        onDoubleClick={handleCardDoubleClick}
        onClick={handleCardClick}
        onPointerDown={handlePointerDown}
        onWheel={handleWheel}
        transition={CARD_TWEEN}
        animate={{
          opacity: visible ? 1 : 0,
          scale: visible ? 1 : 0.92,
        }}
        initial={false}
      >
        {!lowQuality && <BlurLayer artSrc={artSrc} />}

        <ProgressFill
          scrubbing={scrubTargetMs !== null}
          lowQuality={lowQuality}
          ratio={progressFraction}
        />

        {/* Content Row */}
        {/* as in the mini player, the cover nearly fills the card height, taller than the
            two text lines: 5px margin, corner radius near the card one (16 - 5) */}
        <div className={CARD_ROW}>
          {/* left side: art plus track info (all of it drags the window) */}
          <div
            onMouseLeave={() => setInfoHovered(false)}
            onMouseEnter={() => setInfoHovered(true)}
            className={CARD_INFO}
          >
            <ArtTile artSrc={artSrc} />

            {/* like the mini player: old title and artist exit upward and the new pair enters
                from below, sharing one grid cell so the layout never reflows */}
            <TrackCaption
              isParentHovered={infoHovered}
              artist={view.track?.artist || ""}
              title={view.track?.title || tr("overlay.no_track_playing")}
              trackKey={view.track?.id ?? "none"}
            />
          </div>

          {/* right side: like button plus prev, play/pause and next controls */}
          <PlaybackButtons
            onAction={sendAction}
            playingNow={playingNow}
            nextLabel={tr("overlay.next")}
            playLabel={playingNow ? tr("player.pause") : tr("player.play")}
            previousLabel={tr("overlay.previous")}
            likeLabel={view.isLiked ? tr("overlay.unlike") : tr("overlay.like")}
            hideLike={isLocalId(view.track?.id)}
            accent={view.accent}
            liked={view.isLiked}
          />
        </div>
      </M.div>

      <LyricsTray
        onClosed={handleTrayClosed}
        mascot={view.mascot === true}
        playing={playingNow && shown && scrubTargetMs === null}
        getPositionMs={() => scrubTargetMs ?? exactPosMs()}
        positionMs={scrubTargetMs ?? exactPosMs()}
        cursor={cursor}
        lyrics={lyrics}
        open={trayOpen}
      />
    </div>
  );
};

export default OverlayPlayer;
