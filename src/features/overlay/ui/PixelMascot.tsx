import { useLayoutEffect, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { useLowQualityMode } from "@/shared/lib/lowQuality";

// a little pixel critter shown as an easter egg in the overlay settings: X is body, E is eye
const MASCOT_REST = [
  "..............",
  "..............",
  "...XXXXXXXX...",
  "...XEXXXXEX...",
  ".XXXXXXXXXXXX.",
  "...XXXXXXXX...",
  "...XXXXXXXX...",
  "...X.X..X.X...",
];

const mirrorFrame = (frame: string[]): string[] =>
  frame.map((row) => [...row].reverse().join(""));

// eyes shut for a blink
const MASCOT_BLINK = MASCOT_REST.map((row) => row.replace(/E/g, "X"));

// the bounce's dip: one pixel lower and wider, arms out, little legs splayed
const MASCOT_SQUISH = [
  "..............",
  "..............",
  "..............",
  "..XXXXXXXXXX..",
  "..XXEXXXXEXX..",
  "XXXXXXXXXXXXXX",
  "..XXXXXXXXXX..",
  "..X..X..X..X..",
];

// springing up with a lean to the left, a pixel over, waving the left arm, right arm hanging
const MASCOT_SWAY = [
  "..............",
  "..XXXXXXXX....",
  "X.XEXXXXEX....",
  "XXXXXXXXXXX...",
  "..XXXXXXXX.X..",
  "..XXXXXXXX....",
  "..X.X..X.X....",
  "..X.X..X.X....",
];

// turning round, drawn frame by frame: side on to the right, its back (no eyes), side on to
// the left, and facing front again
const MASCOT_SIDE = [
  "..............",
  "..............",
  "....XXXXXX....",
  "....XXXXEX....",
  "....XXXXXXXX..",
  "....XXXXXX....",
  "....XXXXXX....",
  "....X.X.X.X...",
];

// frame by frame with no tweening: dip, spring up to the left, land; dip, to the right, land
const MASCOT_DANCE = [
  MASCOT_SQUISH,
  MASCOT_SWAY,
  MASCOT_REST,
  MASCOT_SQUISH,
  mirrorFrame(MASCOT_SWAY),
  MASCOT_REST,
];

const MASCOT_TURN = [
  MASCOT_SIDE,
  MASCOT_BLINK,
  mirrorFrame(MASCOT_SIDE),
  MASCOT_REST,
];

const TURN_STEP_MS = 90;
// it blinks on every fourth round of the dance, and now and then while standing still
const BLINK_EVERY_ROUNDS = 4;
const IDLE_BLINK_EVERY_TICKS = 24;
const DANCE_STEP_MS = 160;
const MASCOT_COLORS: Record<string, string> = { X: "#d97757", E: "#000000" };
const MASCOT_COLS = MASCOT_REST[0]!.length;
const MASCOT_ROWS = MASCOT_REST.length;

function onBlinkTick(tick: number): boolean {
  return tick % IDLE_BLINK_EVERY_TICKS === IDLE_BLINK_EVERY_TICKS - 1;
}

function danceFrame(tick: number, dancing: boolean): string[] {
  if (!dancing) {
    return onBlinkTick(tick) ? MASCOT_BLINK : MASCOT_REST;
  }
  const frame = MASCOT_DANCE[tick % MASCOT_DANCE.length]!;
  const round = Math.floor(tick / MASCOT_DANCE.length);
  const blinkRound = round % BLINK_EVERY_ROUNDS === BLINK_EVERY_ROUNDS - 1;
  return frame === MASCOT_REST && blinkRound ? MASCOT_BLINK : frame;
}

// the hop moves in whole steps too, like a sprite would
function stepEase(count: number): (t: number) => number {
  return (t) => Math.round(t * count) / count;
}

/** ticks the dance (or the idle blink) along, four frames a second */
function useDanceTick(active: boolean, lowQuality: boolean): number {
  const [tick, setTick] = useState(0);
  useLayoutEffect(() => {
    setTick(0);
    if (lowQuality) return;
    const timer = window.setInterval(
      () => setTick((current) => current + 1),
      DANCE_STEP_MS,
    );
    return () => window.clearInterval(timer);
  }, [active, lowQuality]);
  return tick;
}

/** runs the turn-round once per hop, over whatever the dance is doing */
function useTurnCycle(hopKey: string, lowQuality: boolean): number | null {
  const [turn, setTurn] = useState<number | null>(null);
  useLayoutEffect(() => {
    setTurn(0);
    if (lowQuality) return;
    const timer = window.setInterval(() => {
      setTurn((current) =>
        current === null || current + 1 >= MASCOT_TURN.length
          ? null
          : current + 1,
      );
    }, TURN_STEP_MS);
    const stop = window.setTimeout(
      () => window.clearInterval(timer),
      TURN_STEP_MS * MASCOT_TURN.length,
    );
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [hopKey, lowQuality]);
  return turn;
}

function shownFrame(
  tick: number,
  dancing: boolean,
  turn: number | null,
  lowQuality: boolean,
): string[] {
  if (lowQuality) return MASCOT_REST;
  if (turn !== null) return MASCOT_TURN[turn]!;
  return danceFrame(tick, dancing);
}

export interface PixelMascotProps {
  /** every new value makes it hop and turn round once */
  hopKey: string;
  /** dances while true, stands and blinks otherwise */
  dancing: boolean;
  /** screen pixels per sprite pixel */
  pixel?: number;
  /** where it sits (it is absolutely positioned by its parent's rules) */
  className?: string;
  style?: CSSProperties;
}

/** Dances frame by frame; on every new `hopKey` it hops and turns once around itself. */
export function PixelMascot({
  hopKey,
  dancing,
  pixel = 2,
  className,
  style,
}: PixelMascotProps) {
  const lowQuality = useLowQualityMode();
  const tick = useDanceTick(dancing, lowQuality);
  const turn = useTurnCycle(hopKey, lowQuality);
  const frame = shownFrame(tick, dancing, turn, lowQuality);
  const bob = lowQuality ? 0 : [0, -4 * pixel, 0];

  return (
    <motion.div
      key={hopKey}
      aria-hidden
      className={className}
      style={{
        ...style,
        width: MASCOT_COLS * pixel,
        height: MASCOT_ROWS * pixel,
      }}
      animate={{ y: bob }}
      transition={
        lowQuality
          ? { duration: 0 }
          : {
              duration: (TURN_STEP_MS * MASCOT_TURN.length) / 1000,
              ease: stepEase(4),
            }
      }
    >
      <svg
        width={MASCOT_COLS * pixel}
        height={MASCOT_ROWS * pixel}
        viewBox={`0 0 ${MASCOT_COLS} ${MASCOT_ROWS}`}
        shapeRendering="crispEdges"
        className="block"
      >
        {frame.flatMap((row, y) =>
          [...row].map((cell, x) =>
            MASCOT_COLORS[cell] ? (
              <rect
                key={`${x}:${y}`}
                x={x}
                y={y}
                width={1}
                height={1}
                fill={MASCOT_COLORS[cell]}
              />
            ) : null,
          ),
        )}
      </svg>
    </motion.div>
  );
}
