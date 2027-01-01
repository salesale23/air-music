import {
  useState as useNumericState,
  useRef as useElementRef,
  useEffect as useLifecycleEffect,
  memo as memoize,
} from "react";
import { motion as Motion } from "framer-motion";
import {
  VolumeCross as MuteGlyph,
  VolumeSmall as LowGlyph,
  VolumeLoud as LoudGlyph,
} from "@solar-icons/react";
import * as morphIcons from "./morphPlayerIcons";

const {
  PlayerMorphIcon: MorphSpeakerIcon,
  ICON_VOLUME_MUTE: VOLUME_GLYPH_MUTE,
  ICON_VOLUME_LOW: VOLUME_GLYPH_LOW,
  ICON_VOLUME_HIGH: VOLUME_GLYPH_HIGH,
} = morphIcons;
import { usePlayerState as usePlayerSnapshot } from "../hooks/usePlayerState";
import { playerEngine as playbackEngine } from "../engine/playerEngine";
import {
  toVolumeGain as gainFromLevel,
  toVolumeLevel as levelFromGain,
} from "../engine/volume";
import { useTranslation as useI18n } from "@/languages";
import { clamp01 as clampUnit } from "@/shared/lib/utils";
import { SLIDER_TRACK_ROW_CLASS as TRACK_ROW_CLASS } from "./sliderClasses";
import {
  GROUP_HOVER_MUTED_CLASS as HOVER_MUTED_GROUP,
  INTERACTIVE_TEXT_CLASS as ACTIVE_INTERACTIVE_TEXT,
  QUIET_INTERACTIVE_TEXT_CLASS as QUIET_INTERACTIVE_TEXT,
} from "@/shared/ui/stateClasses";

export type VolumePickerProps = {
  className?: string;
  showIcon?: boolean;
  showValue?: boolean;
  orientation?: "vertical" | "horizontal";
  size?: "sm" | "md" | "lg";
  trackClassName?: string; // overrides the track background class
  fillClassName?: string;
  iconClassName?: string;
  iconSize?: number;
  valueClassName?: string; // overrides the value label class
  trackBg?: string;
  trackActiveBg?: string;
  fillColor?: string;
  onVolumeChange?: (nextLevel: number) => void;
  onDraggingChange?: (draggingNow: boolean) => void;
};

/** Pointer position -> 0..1 level along the track (vertical tracks measure from the bottom). */
function pointerToLevel(
  bounds: DOMRect | undefined,
  clientX: number,
  clientY: number,
  verticalTrack: boolean,
  fallbackLevel: number,
): number {
  if (!bounds) return fallbackLevel;
  if (verticalTrack) {
    return bounds.height === 0
      ? fallbackLevel
      : clampUnit((bounds.bottom - clientY) / bounds.height);
  }
  return bounds.width === 0
    ? fallbackLevel
    : clampUnit((clientX - bounds.left) / bounds.width);
}

const CONTAINER_HEIGHTS = {
  sm: "h-[24px]",
  md: "h-[28px]",
  lg: "h-[32px]",
} as const;
const TRACK_HEIGHTS = { sm: "h-[6px]", md: "h-[7px]", lg: "h-[8px]" } as const;
const ICON_SIZE_BY_SIZE = { sm: 16, md: 18, lg: 20 } as const;
const SPRING_TRANSITION = {
  type: "spring",
  stiffness: 400,
  damping: 30,
  mass: 0.8,
} as const;

const OUTLINE_WEIGHT = "Outline";
const SLIDER_ROLE = "slider";
const BUTTON_TYPE = "button";
const HORIZONTAL_AXIS = "horizontal";
const VERTICAL_AXIS = "vertical";
const KEY_HOME = "Home";
const KEY_END = "End";
const KEY_LEFT = "ArrowLeft";
const KEY_RIGHT = "ArrowRight";
const KEY_UP = "ArrowUp";
const KEY_DOWN = "ArrowDown";
const EVENT_POINTER_MOVE = "pointermove";
const EVENT_POINTER_UP = "pointerup";
const EVENT_POINTER_CANCEL = "pointercancel";

const SLIDER_VERTICAL_CLASS =
  "relative flex h-[72px] w-full items-center justify-center cursor-pointer outline-none px-1";
const MORPH_WRAP_CLASS =
  "flex items-center justify-center transition-transform duration-150 ease-out hover:scale-110 active:scale-90";
const TRACK_ACTIVE_VERTICAL = "bg-black/[0.18] dark:bg-white/[0.22]";
const TRACK_IDLE_VERTICAL = "bg-fill-hover";
const FILL_ACTIVE_VERTICAL = "bg-text-primary dark:bg-white";
const TRACK_ACTIVE_HORIZONTAL = "bg-black/[0.22] dark:bg-white/[0.28]";
const TRACK_IDLE_HORIZONTAL = "bg-black/[0.12] dark:bg-white/[0.18]";
const FILL_ACTIVE_HORIZONTAL = "bg-text-primary";
const VALUE_FALLBACK_CLASS = "text-text-tertiary";
const DURATION_ZERO = "duration-0";
const DURATION_SHORT = "duration-100";
const VALUE_VERTICAL_BASE = `w-full text-center text-[10px] font-medium tabular-nums tracking-tight leading-[12px]`;
const TRACK_VERTICAL_BASE = `relative w-[6px] h-full rounded-full overflow-hidden origin-center transition-colors duration-150`;
const FILL_VERTICAL_BASE = `absolute inset-x-0 bottom-0 rounded-full`;
const ICON_VERTICAL_BASE = `flex h-[18px] w-[18px] shrink-0 items-center justify-center border-none bg-transparent p-0`;
const ICON_HORIZONTAL_BASE = `flex h-full min-w-[24px] shrink-0 items-center justify-center border-none bg-transparent p-0`;
const TRACK_HORIZONTAL_BASE = `relative w-full rounded-full overflow-hidden origin-center transition-colors duration-150`;
const FILL_HORIZONTAL_BASE = `absolute inset-y-0 left-0 rounded-full`;
const VALUE_HORIZONTAL_BASE = `w-[32px] shrink-0 text-right text-caption font-[500] tabular-nums`;

const VolumePickerView = memoize(function VolumePicker({
  className: extraClass = "",
  showIcon = true,
  showValue = false,
  orientation: axis = HORIZONTAL_AXIS,
  size: pickerSize = "md",
  trackClassName: trackClass = "",
  fillClassName: fillClass = "",
  iconClassName: iconClass = "",
  iconSize: iconSizeProp,
  valueClassName: valueClass = "",
  trackBg: trackBackground,
  trackActiveBg: activeTrackBackground,
  fillColor: fillTint,
  onVolumeChange: onLevelChange,
  onDraggingChange: onDragChange,
}: VolumePickerProps) {
  const { t } = useI18n();
  const vertical = axis === VERTICAL_AXIS;
  const player = usePlayerSnapshot();
  const volumeLevel = levelFromGain(player.volume);

  const [hovered, setHovered] = useNumericState(false);
  const [dragging, setDragging] = useNumericState(false);
  const [dragLevel, setDragLevel] = useNumericState<number | null>(null);
  const lastNonZero = useElementRef<number>(0.7);
  const trackRef = useElementRef<HTMLDivElement>(null);

  useLifecycleEffect(() => {
    onDragChange?.(dragging);
  }, [dragging, onDragChange]);

  const currentLevel = dragging && dragLevel !== null ? dragLevel : volumeLevel;
  const pct = Math.round(currentLevel * 100);
  const highlighted = hovered || dragging;
  const volumeLabel = t("player.volume");
  const muteLabel = volumeLevel === 0 ? t("player.unmute") : t("player.mute");

  const applyLevel = (level: number) => {
    const clamped = clampUnit(level);
    playbackEngine.setVolume(gainFromLevel(clamped));
    if (clamped > 0) lastNonZero.current = clamped;
    onLevelChange?.(clamped);
  };

  const levelAt = (clientX: number, clientY: number) =>
    pointerToLevel(
      trackRef.current?.getBoundingClientRect(),
      clientX,
      clientY,
      vertical,
      currentLevel,
    );

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    setDragging(true);
    const target = e.target as HTMLElement;
    target.setPointerCapture?.(e.pointerId);

    const startLevel = levelAt(e.clientX, e.clientY);
    setDragLevel(startLevel);
    applyLevel(startLevel);

    const moveHandler = (ev: PointerEvent) => {
      const lvl = levelAt(ev.clientX, ev.clientY);
      setDragLevel(lvl);
      applyLevel(lvl);
    };

    const upHandler = (ev: PointerEvent) => {
      setDragging(false);
      setDragLevel(null);
      try {
        target.releasePointerCapture?.(ev.pointerId);
      } catch {}
      window.removeEventListener(EVENT_POINTER_MOVE, moveHandler);
      window.removeEventListener(EVENT_POINTER_UP, upHandler);
      window.removeEventListener(EVENT_POINTER_CANCEL, upHandler);
    };

    window.addEventListener(EVENT_POINTER_MOVE, moveHandler);
    window.addEventListener(EVENT_POINTER_UP, upHandler);
    window.addEventListener(EVENT_POINTER_CANCEL, upHandler);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    e.preventDefault();
    applyLevel(clampUnit(currentLevel + (e.deltaY < 0 ? 0.04 : -0.04)));
  };

  const onSliderKey = (e: React.KeyboardEvent) => {
    if (e.key === KEY_RIGHT || e.key === KEY_UP) {
      e.preventDefault();
      applyLevel(currentLevel + 0.05);
    } else if (e.key === KEY_LEFT || e.key === KEY_DOWN) {
      e.preventDefault();
      applyLevel(currentLevel - 0.05);
    } else if (e.key === KEY_HOME) {
      e.preventDefault();
      applyLevel(0);
    } else if (e.key === KEY_END) {
      e.preventDefault();
      applyLevel(1);
    }
  };

  const toggleMute = () => {
    if (volumeLevel > 0) {
      lastNonZero.current = volumeLevel;
      applyLevel(0);
    } else {
      applyLevel(lastNonZero.current || 0.7);
    }
  };

  const containerHeight = CONTAINER_HEIGHTS[pickerSize];
  const trackHeight = TRACK_HEIGHTS[pickerSize];
  const iconSizePx = iconSizeProp ?? ICON_SIZE_BY_SIZE[pickerSize];

  const trackBgAnimate = trackBackground
    ? {
        backgroundColor: highlighted
          ? activeTrackBackground || trackBackground
          : trackBackground,
      }
    : {};

  const enter = () => setHovered(true);
  const leave = () => setHovered(false);
  const dragDuration = dragging ? DURATION_ZERO : DURATION_SHORT;

  if (vertical) {
    return (
      <div
        className={`group relative flex flex-col items-center gap-[6px] w-full select-none prevent-seek ${extraClass}`}
        onWheel={handleWheel}
        onMouseEnter={enter}
        onMouseLeave={leave}
      >
        {showValue && (
          <span
            className={`${VALUE_VERTICAL_BASE} ${!valueClass ? VALUE_FALLBACK_CLASS : ""} transition-colors ${valueClass}`}
          >
            {pct}%
          </span>
        )}

        <div
          role={SLIDER_ROLE}
          aria-label={volumeLabel}
          aria-orientation={VERTICAL_AXIS}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          tabIndex={0}
          onKeyDown={onSliderKey}
          onPointerDown={startDrag}
          className={SLIDER_VERTICAL_CLASS}
        >
          <Motion.div
            ref={trackRef}
            initial={false}
            animate={{
              scaleX: highlighted ? 1.25 : 1,
              ...trackBgAnimate,
            }}
            transition={SPRING_TRANSITION}
            className={`${TRACK_VERTICAL_BASE} ${!trackBackground ? (highlighted ? TRACK_ACTIVE_VERTICAL : TRACK_IDLE_VERTICAL) : ""} ${trackClass}`}
          >
            <div
              className={`${FILL_VERTICAL_BASE} ${!fillTint && !fillClass ? FILL_ACTIVE_VERTICAL : ""} transition-[height] ease-out ${dragDuration} ${fillClass}`}
              style={{
                height: `${pct}%`,
                ...(fillTint ? { backgroundColor: fillTint } : {}),
              }}
            />
          </Motion.div>
        </div>

        {showIcon && (
          <button
            type={BUTTON_TYPE}
            onClick={toggleMute}
            aria-label={muteLabel}
            className={`${ICON_VERTICAL_BASE} ${!iconClass ? QUIET_INTERACTIVE_TEXT : ""} transition-colors duration-150 ease-out cursor-pointer ${iconClass}`}
          >
            <span className={MORPH_WRAP_CLASS}>
              {pct === 0 ? (
                <MuteGlyph size={15} weight={OUTLINE_WEIGHT} />
              ) : pct < 40 ? (
                <LowGlyph size={15} weight={OUTLINE_WEIGHT} />
              ) : (
                <LoudGlyph size={15} weight={OUTLINE_WEIGHT} />
              )}
            </span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`group relative flex ${containerHeight} items-center gap-[10px] select-none prevent-seek ${extraClass}`}
      onWheel={handleWheel}
      onMouseEnter={enter}
      onMouseLeave={leave}
    >
      {showIcon && (
        <button
          type={BUTTON_TYPE}
          onClick={toggleMute}
          aria-label={muteLabel}
          className={`${ICON_HORIZONTAL_BASE} ${!iconClass ? ACTIVE_INTERACTIVE_TEXT : ""} transition-colors duration-150 ease-out cursor-pointer ${iconClass}`}
        >
          <span className={MORPH_WRAP_CLASS}>
            <MorphSpeakerIcon
              icon={
                pct === 0
                  ? VOLUME_GLYPH_MUTE
                  : pct < 40
                    ? VOLUME_GLYPH_LOW
                    : VOLUME_GLYPH_HIGH
              }
              size={iconSizePx}
            />
          </span>
        </button>
      )}

      <div
        role={SLIDER_ROLE}
        aria-label={volumeLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        tabIndex={0}
        onKeyDown={onSliderKey}
        onPointerDown={startDrag}
        className={TRACK_ROW_CLASS}
      >
        <Motion.div
          ref={trackRef}
          initial={false}
          animate={{
            scaleY: highlighted ? (pickerSize === "sm" ? 1.35 : 1.3) : 1,
            ...trackBgAnimate,
          }}
          transition={SPRING_TRANSITION}
          className={`${TRACK_HORIZONTAL_BASE} ${trackHeight} ${!trackBackground ? (highlighted ? TRACK_ACTIVE_HORIZONTAL : TRACK_IDLE_HORIZONTAL) : ""} ${trackClass}`}
        >
          <div
            className={`${FILL_HORIZONTAL_BASE} ${!fillTint && !fillClass ? FILL_ACTIVE_HORIZONTAL : ""} transition-[width] ease-out ${dragDuration} ${fillClass}`}
            style={{
              width: `${pct}%`,
              ...(fillTint ? { backgroundColor: fillTint } : {}),
            }}
          />
        </Motion.div>
      </div>

      {showValue && (
        <span
          className={`${VALUE_HORIZONTAL_BASE} ${!valueClass ? HOVER_MUTED_GROUP : ""} transition-colors ${valueClass}`}
        >
          {pct}%
        </span>
      )}
    </div>
  );
});

export const VolumePicker = VolumePickerView;

export default VolumePickerView;
