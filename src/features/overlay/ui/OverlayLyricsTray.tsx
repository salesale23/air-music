import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { TRACK_SWAP_EASE } from "@/features/player/ui/CrossfadeCover";
import type {
  OverlayLyricLine,
  OverlayLyrics,
  OverlayLyricWord,
} from "../contracts";
import type { LyricCursor } from "../lib/overlayLyrics";
import { PixelMascot } from "./PixelMascot";
import { useLowQualityMode } from "@/shared/lib/lowQuality";

/** how far the tray shows below the card; the window grows by this (electron/overlay.ts) */
export const LYRICS_TRAY_HEIGHT = 46;
// the part of the tray tucked under the card, so the card's rounded bottom sits on it
const TUCK_PX = 16;
// the card's own height and the window's padding around it
const CARD_H = 48;
const WINDOW_PADDING = 4;
// the text's inset from the tray's sides
const TEXT_INSET = 14;

const TRAY_SLIDE = { duration: 0.36, ease: TRACK_SWAP_EASE };
const LINE_SWAP = { duration: 0.3, ease: TRACK_SWAP_EASE };
const TRAY_SHUT = { y: -LYRICS_TRAY_HEIGHT, opacity: 0 };
const TRAY_OPEN = { y: 0, opacity: 1 };
const LINE_ENTER = { y: 12, opacity: 0 };
const LINE_REST = { y: 0, opacity: 1 };
const LINE_LEAVE = { y: -12, opacity: 0 };

// a line too long for the tray scrolls through while it is sung: it holds still this long at
// the start and the end, and a line with no next one is taken to tail this long
const SCROLL_HOLD_MS = 700;
const LAST_LINE_MS = 5_000;
// a pause only makes sense when the line is long enough for three of them
const MIN_HOLD_SPAN_MS = SCROLL_HOLD_MS * 3;

// Braccato-style syllable/token sweep tuning:
// one 240%-wide gradient with a feathered transition between 42% and 58%:
// - backgroundPosition 100% -> visible slice [58.3%..100%] = 100% dim
// - backgroundPosition 0%   -> visible slice [0%..41.7%]   = 100% bright
// sliding backgroundPosition 100% -> 0% never toggles color/clip and never dims at the end.
const SWEEP_GRADIENT =
  "linear-gradient(90deg, rgba(255, 255, 255, 1) 0%, rgba(255, 255, 255, 1) 42%, rgba(255, 255, 255, 0.42) 58%, rgba(255, 255, 255, 0.42) 100%)";
const INSTANT_FILL_MS = 140; // very short syllables/tokens snap bright immediately like Braccato
const CAMERA_SMOOTHING = 7.5; // exponential damping rate (1/s)
const MAX_FRAME_DT_SEC = 0.1;
const FILL_LIFT_PX = 1.1;
const SWEEP_WIDTH = "240% 100%";
const SWEEP_REST_POSITION = "100% 0%";

// the lyrics look of the fullscreen player (lyrics/canvas/fonts.ts), at tray size
const LYRIC_FONT_CLASS =
  "font-montserrat text-[13px] font-[600] leading-[16px] tracking-[-0.01em]";

// text running past the tray's sides fades out instead of being cut
const EDGE_FADE =
  "linear-gradient(to right, transparent 0%, black 8%, black 92%, transparent 100%)";

const TRAY_BOX: CSSProperties = {
  left: WINDOW_PADDING,
  right: WINDOW_PADDING,
  top: WINDOW_PADDING + CARD_H - TUCK_PX,
  height: TUCK_PX + LYRICS_TRAY_HEIGHT - WINDOW_PADDING,
};

const CLIP_BOX: CSSProperties = {
  top: TUCK_PX,
  maskImage: EDGE_FADE,
  WebkitMaskImage: EDGE_FADE,
};

const WORD_PIECE_STYLE: CSSProperties = {
  backgroundImage: SWEEP_GRADIENT,
  backgroundSize: SWEEP_WIDTH,
  backgroundPosition: SWEEP_REST_POSITION,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};

export interface OverlayLyricsTrayProps {
  /** the tray is out (lyrics found for the track on screen) */
  open: boolean;
  lyrics: OverlayLyrics | null;
  cursor: LyricCursor;
  /** where playback is now (or the scrub), for scrolling a long line */
  positionMs: number;
  /** live high-frequency clock reader for 60fps token/syllable sweep */
  getPositionMs?: () => number;
  playing: boolean;
  /** the pixel mascot easter egg is switched on (overlay settings) */
  mascot?: boolean;
  /** the tray has slid back under the card: the window can shrink */
  onClosed: () => void;
}

/**
 * A black tray hugging the card from below with the line being sung. It slides down from under
 * the card when lyrics are found and back up when they are gone. Each new line comes in from
 * below while the old one leaves upwards. A line-timed line sits in the middle, or scrolls
 * through while sung when it is too long; with token timings the line slides token by token,
 * keeping the active token in the middle. Before the lead line and in instrumental breaks three
 * dots breathe in the middle.
 */
export function OverlayLyricsTray({
  open,
  lyrics,
  cursor,
  positionMs,
  getPositionMs,
  playing,
  mascot = false,
  onClosed,
}: OverlayLyricsTrayProps) {
  const activeLine =
    lyrics && cursor.line >= 0 ? lyrics.lines[cursor.line] : null;
  const upcomingLine = lyrics && lyrics.lines[cursor.line + 1];
  const lineId = `${lyrics?.trackId ?? ""}:${cursor.line}`;
  const upcomingStartMs = upcomingLine ? upcomingLine.t : undefined;
  const wordTimed = Boolean(lyrics?.wordLevel && activeLine?.words);

  return (
    <AnimatePresence onExitComplete={onClosed}>
      {open && (
        <motion.div
          key="lyrics-tray"
          aria-live="off"
          className="pointer-events-none absolute z-0 rounded-b-[16px] bg-black"
          style={TRAY_BOX}
          initial={TRAY_SHUT}
          animate={TRAY_OPEN}
          exit={TRAY_SHUT}
          transition={TRAY_SLIDE}
        >
          <div
            className="absolute inset-x-0 bottom-0 overflow-hidden rounded-b-[16px]"
            style={CLIP_BOX}
          >
            <AnimatePresence initial={false}>
              <motion.div
                key={lineId}
                className="absolute inset-0 flex items-center justify-center"
                initial={LINE_ENTER}
                animate={LINE_REST}
                exit={LINE_LEAVE}
                transition={LINE_SWAP}
              >
                {activeLine && activeLine.text ? (
                  <div className="flex min-w-0 flex-col items-center gap-[1px]">
                    {wordTimed ? (
                      <KaraokeWordLine
                        line={activeLine}
                        nextStartMs={upcomingStartMs}
                        positionMs={positionMs}
                        getPositionMs={getPositionMs}
                        playing={playing}
                      />
                    ) : (
                      <ScrollLine
                        text={activeLine.text}
                        startMs={activeLine.t}
                        endMs={
                          upcomingLine
                            ? upcomingLine.t
                            : activeLine.t + LAST_LINE_MS
                        }
                        positionMs={positionMs}
                        playing={playing}
                      />
                    )}
                    {activeLine.romanization ? (
                      <span className="max-w-full truncate text-[10px] leading-[12px] text-white/55">
                        {activeLine.romanization}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <PulseDots />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
          {/* the easter egg: half off the tray's bottom left corner, in the window's margin */}
          {mascot && (
            <PixelMascot
              hopKey={lineId}
              dancing={playing}
              className="absolute z-10"
              style={{ left: -3, bottom: -6 }}
            />
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface ScrollSpan {
  from: number;
  to: number;
}

interface MarqueeLineProps {
  text: string;
  startMs: number;
  endMs: number;
  positionMs: number;
  playing: boolean;
}

/** the stretch of the line that actually scrolls: both ends pause still for a moment when the line is long */
function scrollSpan(startMs: number, endMs: number): ScrollSpan {
  const pause = endMs - startMs > MIN_HOLD_SPAN_MS ? SCROLL_HOLD_MS : 0;
  const from = startMs + pause;
  return { from, to: Math.max(from + 1, endMs - pause) };
}

function scrollProgress(positionMs: number, span: ScrollSpan): number {
  return Math.min(
    1,
    Math.max(0, (positionMs - span.from) / (span.to - span.from)),
  );
}

/** playing: glide on to the end in the time that is left after the start pause; paused: stay put */
function scrollTransition(
  playing: boolean,
  positionMs: number,
  span: ScrollSpan,
  lightweight: boolean,
) {
  if (lightweight) return { duration: 0 };
  if (!playing) return { duration: 0.2 };
  return {
    duration: Math.max(0, span.to - Math.max(positionMs, span.from)) / 1000,
    delay: Math.max(0, span.from - positionMs) / 1000,
    ease: "linear" as const,
  };
}

/**
 * A line-timed line: in the middle when it fits; when it does not, it starts at the left and
 * scrolls to its end while it is sung (holding a moment at both ends), stopping on a pause.
 */
function ScrollLine({
  text,
  startMs,
  endMs,
  positionMs,
  playing,
}: MarqueeLineProps) {
  const lightweight = useLowQualityMode();
  const labelRef = useRef<HTMLSpanElement>(null);
  const [overflowWidth, setOverflowPx] = useState(0);

  useLayoutEffect(() => {
    const label = labelRef.current;
    const room = (label?.parentElement?.clientWidth ?? 0) - TEXT_INSET * 2;
    setOverflowPx(label ? Math.max(0, label.scrollWidth - room) : 0);
  }, [text]);

  const span = scrollSpan(startMs, endMs);
  const stillX = -overflowWidth * scrollProgress(positionMs, span);
  const glideX = playing && !lightweight ? -overflowWidth : stillX;
  const transition = scrollTransition(playing, positionMs, span, lightweight);
  const isOverflowing = overflowWidth > 0;

  return (
    <div
      className={`flex w-full min-w-0 ${isOverflowing ? "justify-start" : "justify-center"}`}
      style={{ paddingLeft: TEXT_INSET, paddingRight: TEXT_INSET }}
    >
      <motion.span
        ref={labelRef}
        className={`block shrink-0 whitespace-nowrap text-white ${LYRIC_FONT_CLASS}`}
        initial={false}
        animate={{ x: isOverflowing ? glideX : 0 }}
        transition={isOverflowing ? transition : { duration: 0 }}
      >
        {text}
      </motion.span>
    </div>
  );
}

interface BoxMetrics {
  left: number;
  width: number;
  startMs: number;
  endMs: number;
}

interface RowGeometry {
  totalWidth: number;
  boxes: BoxMetrics[];
}

/** where a box ends in time: its own end, or a guess from the next box / line when it has none */
function resolvePieceEnd(
  token: OverlayLyricWord,
  nextToken: OverlayLyricWord | undefined,
  nextStartMs: number | undefined,
): number {
  const hasNextStart = nextToken !== undefined && nextToken.t > token.t;
  let fallbackEnd = token.t + 450;
  if (hasNextStart) {
    fallbackEnd = nextToken.t;
  } else if (nextStartMs && nextStartMs > token.t) {
    fallbackEnd = Math.min(nextStartMs, token.t + 900);
  }
  const rawEnd = token.e > token.t ? token.e : fallbackEnd;
  // never let a syllable's end time bleed past the next syllable's start
  const endMs = hasNextStart ? Math.min(rawEnd, nextToken.t) : rawEnd;
  return Math.max(token.t, endMs);
}

function measureWordPieces(
  tokens: readonly OverlayLyricWord[],
  nodes: readonly (HTMLSpanElement | null)[],
  nextStartMs?: number,
): BoxMetrics[] {
  return tokens.map((token, slot) => {
    const node = nodes[slot];
    return {
      left: node ? node.offsetLeft : 0,
      width: node ? node.offsetWidth : 0,
      startMs: token.t,
      endMs: resolvePieceEnd(token, tokens[slot + 1], nextStartMs),
    };
  });
}

/** how much of a box is filled at `clockMs`: 0 before it starts, 1 once it is done */
function litFraction(
  clockMs: number,
  box: BoxMetrics,
  next: BoxMetrics | undefined,
): number {
  if (clockMs < box.startMs) return 0;
  const length = box.endMs - box.startMs;
  const settled =
    clockMs >= box.endMs || (next !== undefined && clockMs >= next.startMs);
  if (length <= INSTANT_FILL_MS || settled) return 1;
  return Math.min(1, Math.max(0, (clockMs - box.startMs) / length));
}

/**
 * Paints one frame straight onto the DOM: each box's sweep position and micro-rise, and the
 * rowEl shift that keeps the active sweep point near the middle (exponentially damped unless `snap`).
 */
function paintWordFrame(
  rowEl: HTMLDivElement,
  nodes: readonly (HTMLSpanElement | null)[],
  layout: RowGeometry,
  offsetRef: { current: number | null },
  clockMs: number,
  deltaSec: number,
  snap: boolean,
): void {
  const { totalWidth, boxes } = layout;
  const lead = boxes[0];
  if (!lead) return;
  const leadCentre = lead.left + lead.width / 2;
  let focusPoint = leadCentre;

  boxes.forEach((box, slot) => {
    const node = nodes[slot];
    if (!node) return;
    const filled = litFraction(clockMs, box, boxes[slot + 1]);
    node.style.backgroundPosition = `${((1 - filled) * 100).toFixed(2)}% 0%`;
    if (filled > 0 && filled < 1) {
      const rise = Math.sin(filled * Math.PI) * FILL_LIFT_PX;
      node.style.transform = `translate3d(0, ${(-rise).toFixed(2)}px, 0)`;
      focusPoint = box.left + box.width * filled;
    } else {
      node.style.transform = "translate3d(0, 0, 0)";
      if (filled >= 1) focusPoint = box.left + box.width;
    }
  });

  const tail = boxes[boxes.length - 1]!;
  const tailPoint = tail.left + tail.width / 2;
  const boundedX = Math.min(tailPoint, Math.max(leadCentre, focusPoint));
  const goalOffset = boundedX - totalWidth / 2;

  if (snap || offsetRef.current === null) {
    offsetRef.current = goalOffset;
  } else {
    const blend =
      1 - Math.exp(-Math.min(deltaSec, MAX_FRAME_DT_SEC) * CAMERA_SMOOTHING);
    offsetRef.current += (goalOffset - offsetRef.current) * blend;
  }
  rowEl.style.transform = `translate3d(${(-offsetRef.current).toFixed(2)}px, 0, 0)`;
}

/**
 * Smooth Braccato-style token & syllable wordTimed line:
 * - each syllable/token fills left-to-right with a soft feathered gradient sweep at 60fps
 *   (DOM styles are updated directly, with no per-frame React re-renders);
 * - a subtle vertical micro-rise while actively filling;
 * - a continuously damped camera glide follows the active sweep point instead of snapping
 *   from token to token.
 */
function KaraokeWordLine({
  line,
  nextStartMs,
  positionMs,
  getPositionMs,
  playing,
}: {
  line: OverlayLyricLine;
  nextStartMs?: number;
  positionMs: number;
  getPositionMs?: () => number;
  playing: boolean;
}) {
  const lightweight = useLowQualityMode();
  const tokens = useMemo(() => line.words ?? [], [line.words]);
  const rowRef = useRef<HTMLDivElement>(null);
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const layoutRef = useRef<RowGeometry>({ totalWidth: 0, boxes: [] });
  const offsetRef = useRef<number | null>(null);
  const clockRef = useRef(getPositionMs);
  clockRef.current = getPositionMs;

  useLayoutEffect(() => {
    const rowEl = rowRef.current;
    if (!rowEl) return;
    layoutRef.current = {
      totalWidth: rowEl.offsetWidth,
      boxes: measureWordPieces(tokens, wordRefs.current, nextStartMs),
    };
    offsetRef.current = null;
  }, [line, tokens, nextStartMs]);

  useEffect(() => {
    const readNow = () => clockRef.current?.() ?? positionMs;
    const paint = (clockMs: number, deltaSec: number, snap: boolean) => {
      const rowEl = rowRef.current;
      if (!rowEl) return;
      paintWordFrame(
        rowEl,
        wordRefs.current,
        layoutRef.current,
        offsetRef,
        clockMs,
        deltaSec,
        snap,
      );
    };

    // low quality: paint the current sweep once, without the camera glide or rAF loop
    paint(readNow(), 0, lightweight || offsetRef.current === null);

    if (!playing || lightweight) return;

    let frameId = 0;
    let lastTime = performance.now();
    const tick = (ts: number) => {
      const deltaSec = Math.max(0, (ts - lastTime) / 1000);
      lastTime = ts;
      paint(readNow(), deltaSec, false);
      frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [line, positionMs, playing, lightweight]);

  return (
    <div
      ref={rowRef}
      className={`relative flex shrink-0 items-center whitespace-pre will-change-transform ${LYRIC_FONT_CLASS}`}
    >
      {tokens.map((token, slot) => (
        <span
          key={`${token.t}:${slot}`}
          ref={(node) => {
            wordRefs.current[slot] = node;
          }}
          className="inline-block will-change-transform"
          style={WORD_PIECE_STYLE}
        >
          {token.text}
        </span>
      ))}
    </div>
  );
}

const DOT_SLOTS = [0, 1, 2];
const DOT_BREATHING = { opacity: [0.25, 0.9, 0.25], scale: [0.85, 1.1, 0.85] };
const DOT_STILL = { opacity: 0.7, scale: 1 };
const DOT_TRANSITION = {
  duration: 1.4,
  repeat: Infinity,
  ease: "easeInOut" as const,
};

/** before the lead line and in instrumental breaks: three dots breathing in turn */
function PulseDots() {
  const lightweight = useLowQualityMode();
  return (
    <div className="flex items-center gap-[5px]" aria-hidden>
      {DOT_SLOTS.map((slot) => (
        <motion.span
          key={slot}
          className="block h-[5px] w-[5px] rounded-full bg-white"
          animate={lightweight ? DOT_STILL : DOT_BREATHING}
          transition={
            lightweight
              ? { duration: 0 }
              : { ...DOT_TRANSITION, delay: slot * 0.2 }
          }
        />
      ))}
    </div>
  );
}
