import * as reactApi from "react";
import * as frameMotion from "framer-motion";
import { useTranslation as useTranslator } from "@/languages";
import { formatTrackLength as formatLength } from "@/shared/utils/formatTime";
import { clamp01 as clampUnit } from "@/shared/lib/utils";
import * as sliderClasses from "./sliderClasses";
import type { HoldingPatternMarks as LoopMarks } from "../store/holdingPatternStore";

const {
  useState: useNumericState,
  useRef: useElementRef,
  useCallback: useStableCallback,
  memo: memoize,
} = reactApi;
const MotionBox = frameMotion.motion.div;
const { SLIDER_TRACK_ROW_CLASS: TRACK_ROW_CLASS } = sliderClasses;

type SliderSize = "xs" | "sm" | "md" | "lg";
type ClassProp = string | undefined;
type BgColor = string;

export type TimelineSliderProps = {
  positionMs: number;
  durationMs: number;
  onSeek: (nextMs: number) => void;
  className?: string;
  trackClassName?: ClassProp;
  fillClassName?: ClassProp;
  size?: SliderSize;
  trackBg?: string;
  trackActiveBg?: BgColor;
  fillColor?: string;
  showTime?: boolean;
  onScrub?: (nextMs: number) => void;
  /** Holding Pattern points on the current song, drawn over the track. */
  loopMarks?: LoopMarks | null;
  /** Shows the position and length only: no dragging, clicking or arrow keys. */
  disabled?: boolean;
  /** "rd" uses the redesign type and colour tokens for the time labels. */
  tone?: "legacy" | "rd";
};

export const formatPlaybackTime = (ms: number): string => {
  return ms > 0 ? formatLength(ms) : "0:00";
};

const CONTAINER_HEIGHT = {
  xs: "h-[16px]",
  sm: "h-[20px]",
  md: "h-[24px]",
  lg: "h-[28px]",
} as const;
const TRACK_HEIGHT = {
  xs: "h-[4px]",
  sm: "h-[5px]",
  md: "h-[6px]",
  lg: "h-[7px]",
} as const;
const SCALE_FACTORS = { xs: 1.5, sm: 1.4, md: 1.35, lg: 1.3 } as const;

const KEY_RIGHT = "ArrowRight";
const KEY_LEFT = "ArrowLeft";
const KEY_HOME = "Home";
const KEY_END = "End";
const EVT_MOVE = "pointermove";
const EVT_UP = "pointerup";
const EVT_CANCEL = "pointercancel";
const SPRING_TYPE = "spring";
const SLIDER_ROLE = "slider";
const HIDDEN_TRUE = "true";

const TIME_LEFT_CLASS =
  "text-[11px] leading-none [text-box:trim-both_cap_alphabetic] tabular-nums text-text-tertiary w-[36px] text-right shrink-0 pr-[8px]";
const TIME_RIGHT_CLASS =
  "text-[11px] leading-none [text-box:trim-both_cap_alphabetic] tabular-nums text-text-tertiary w-[36px] shrink-0 pl-[8px]";
const TIME_RD_BASE =
  "leading-none [text-box:trim-both_cap_alphabetic] tabular-nums font-rd-mono text-rd-mono-sm text-rd-on-surface-variant shrink-0";
const TIME_RD_LEFT_CLASS = `${TIME_RD_BASE} w-[40px] text-right pr-[8px]`;
const TIME_RD_RIGHT_CLASS = `${TIME_RD_BASE} w-[40px] pl-[8px]`;
const FILL_BASE_CLASS = `absolute inset-0 rounded-full transition-transform ease-[cubic-bezier(0.22,1,0.36,1)]`;
const FILL_DRAG_CLASS = "duration-0";
const FILL_IDLE_CLASS = "duration-[600ms]";
const FILL_DEFAULT_TINT = "bg-text-primary";
const CAP_BASE_CLASS = `absolute inset-y-0 w-[2px] -translate-x-1/2 rounded-full`;
const BAND_BASE_CLASS = `absolute inset-y-0 rounded-full`;
const TRACK_WRAP_BASE = `relative w-full rounded-full overflow-hidden origin-center`;
const CONTAINER_BASE = `group relative flex`;
const LOOP_ROW_BASE = `pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2`;
const DISABLED_CURSOR = `!cursor-default`;
const CAP_ON = "bg-accent-brand";
const CAP_DIM = "bg-accent-brand/60";
const BAND_ON = "bg-accent-brand/40";
const BAND_DIM = "bg-accent-brand/20";

const showTimeText = formatPlaybackTime;

const SliderImpl = ({
  positionMs: rawPositionMs,
  durationMs: totalMs,
  onSeek: seekTo,
  className: extraClass = "",
  trackClassName: trackClass = "",
  fillClassName: fillClass = "",
  size = "md",
  trackBg: customTrackBg,
  trackActiveBg: customActiveBg,
  fillColor: customFill,
  showTime = false,
  onScrub: scrubTo,
  loopMarks: marks = null,
  disabled: isDisabled = false,
  tone = "legacy",
}: TimelineSliderProps) => {
  const { t: tr } = useTranslator();
  const [hovered, setHovered] = useNumericState(false);
  const [dragging, setDragging] = useNumericState(false);
  const [scrubPos, setScrubPos] = useNumericState<number | null>(null);
  const trackRef = useElementRef<HTMLDivElement>(null);

  const totalDuration = Math.max(0, totalMs);
  const playhead =
    dragging && scrubPos !== null
      ? scrubPos
      : Math.min(Math.max(0, rawPositionMs), totalDuration || Infinity);
  // while playing, the fill steps in whole seconds, eased in, instead
  // of twitching on each position update
  const shownPosition = dragging
    ? playhead
    : Math.floor(playhead / 1000) * 1000;

  const progress =
    totalDuration > 0 ? clampUnit(shownPosition / totalDuration) : 0;
  const pctValue = progress * 100;

  const positionFromPointer = useStableCallback(
    (clientX: number): number => {
      const box = trackRef.current?.getBoundingClientRect();
      if (!box || box.width === 0) return playhead;
      const ratio = clampUnit((clientX - box.left) / box.width);
      return ratio * totalDuration;
    },
    [playhead, totalDuration],
  );

  const beginDrag = useStableCallback(
    (downEvt: React.PointerEvent<HTMLDivElement>) => {
      if (isDisabled) return;
      downEvt.stopPropagation();
      downEvt.preventDefault();
      setDragging(true);
      (downEvt.target as HTMLElement).setPointerCapture?.(downEvt.pointerId);

      const targetPos = positionFromPointer(downEvt.clientX);
      setScrubPos(targetPos);
      scrubTo?.(targetPos);

      const moveHandler = (ev: PointerEvent) => {
        const pos = positionFromPointer(ev.clientX);
        setScrubPos(pos);
        scrubTo?.(pos);
      };

      const upHandler = (ev: PointerEvent) => {
        const finalPos = positionFromPointer(ev.clientX);
        setDragging(false);
        setScrubPos(null);
        try {
          (downEvt.target as HTMLElement).releasePointerCapture?.(ev.pointerId);
        } catch {}
        window.removeEventListener(EVT_MOVE, moveHandler);
        window.removeEventListener(EVT_UP, upHandler);
        window.removeEventListener(EVT_CANCEL, upHandler);
        seekTo(finalPos);
      };

      window.addEventListener(EVT_MOVE, moveHandler);
      window.addEventListener(EVT_UP, upHandler);
      window.addEventListener(EVT_CANCEL, upHandler);
    },
    [positionFromPointer, isDisabled, scrubTo, seekTo],
  );

  const onSliderKey = useStableCallback(
    (keyEvt: React.KeyboardEvent) => {
      if (isDisabled || totalDuration <= 0) return;
      const stepMs = 5000; // 5 seconds
      if (keyEvt.key === KEY_RIGHT) {
        keyEvt.preventDefault();
        seekTo(Math.min(totalDuration, playhead + stepMs));
      } else if (keyEvt.key === KEY_LEFT) {
        keyEvt.preventDefault();
        seekTo(Math.max(0, playhead - stepMs));
      } else if (keyEvt.key === KEY_HOME) {
        keyEvt.preventDefault();
        seekTo(0);
      } else if (keyEvt.key === KEY_END) {
        keyEvt.preventDefault();
        seekTo(totalDuration);
      }
    },
    [playhead, isDisabled, totalDuration, seekTo],
  );

  const boxHeight = CONTAINER_HEIGHT[size];
  const trackHeight = TRACK_HEIGHT[size];
  const scaleY = SCALE_FACTORS[size];

  const active = hovered || dragging;

  const idleTrackBg = customTrackBg ?? "rgba(255, 255, 255, 0.16)";
  const hotTrackBg = customActiveBg ?? "rgba(255, 255, 255, 0.30)";

  // Holding Pattern: the band between start and end, and a cap on each point
  const startPct =
    marks && marks.startMs !== null && totalDuration > 0
      ? clampUnit(marks.startMs / totalDuration) * 100
      : null;
  const endPct =
    marks && marks.endMs !== null && totalDuration > 0
      ? clampUnit(marks.endMs / totalDuration) * 100
      : null;
  const bandWidthPct =
    startPct !== null && endPct !== null && endPct > startPct
      ? endPct - startPct
      : null;
  const bandActive = Boolean(marks?.active);
  const capTone = bandActive ? CAP_ON : CAP_DIM;
  const bandTone = bandActive ? BAND_ON : BAND_DIM;

  return (
    <div
      className={`${CONTAINER_BASE} ${boxHeight} items-center select-none prevent-seek ${extraClass}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {showTime && (
        <span className={tone === "rd" ? TIME_RD_LEFT_CLASS : TIME_LEFT_CLASS}>
          {showTimeText(playhead)}
        </span>
      )}

      <div
        role={SLIDER_ROLE}
        aria-label={tr("player.seek")}
        aria-valuemin={0}
        aria-valuemax={totalDuration}
        aria-valuenow={playhead}
        aria-disabled={isDisabled || undefined}
        tabIndex={isDisabled ? -1 : 0}
        onKeyDown={onSliderKey}
        onPointerDown={beginDrag}
        className={
          isDisabled ? `${TRACK_ROW_CLASS} ${DISABLED_CURSOR}` : TRACK_ROW_CLASS
        }
      >
        <MotionBox
          ref={trackRef}
          initial={false}
          animate={{
            scaleY: active ? scaleY : 1,
            backgroundColor: active ? hotTrackBg : idleTrackBg,
          }}
          transition={{
            type: SPRING_TYPE,
            stiffness: 400,
            damping: 30,
            mass: 0.8,
          }}
          className={`${TRACK_WRAP_BASE} ${trackHeight} ${trackClass}`}
        >
          <div
            className={`${FILL_BASE_CLASS} ${
              dragging ? FILL_DRAG_CLASS : FILL_IDLE_CLASS
            } ${fillClass || FILL_DEFAULT_TINT}`}
            style={{
              transform: `translateX(${pctValue - 100}%)`,
              ...(customFill ? { backgroundColor: customFill } : {}),
            }}
          />
        </MotionBox>
        {startPct !== null || endPct !== null ? (
          <div
            aria-hidden={HIDDEN_TRUE}
            className={`${LOOP_ROW_BASE} ${trackHeight}`}
          >
            {bandWidthPct !== null && startPct !== null ? (
              <span
                className={`${BAND_BASE_CLASS} ${bandTone}`}
                style={{
                  left: `${startPct}%`,
                  width: `${bandWidthPct}%`,
                }}
              />
            ) : null}
            {startPct !== null ? (
              <span
                className={`${CAP_BASE_CLASS} ${capTone}`}
                style={{ left: `${startPct}%` }}
              />
            ) : null}
            {endPct !== null ? (
              <span
                className={`${CAP_BASE_CLASS} ${capTone}`}
                style={{ left: `${endPct}%` }}
              />
            ) : null}
          </div>
        ) : null}
      </div>

      {showTime && (
        <span className={tone === "rd" ? TIME_RD_RIGHT_CLASS : TIME_RIGHT_CLASS}>
          {showTimeText(totalDuration)}
        </span>
      )}
    </div>
  );
};

const SliderComponent = memoize(SliderImpl);

export { SliderComponent as TimelineSlider };
export default SliderComponent;
