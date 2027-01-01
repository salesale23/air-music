import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cn } from "@/shared/lib";

export interface TickRulerProps {
  value: number;
  min: number;
  max: number;
  step: number;
  ariaLabel: string;
  valueText: string;
  onChange: (value: number) => void;
}

const TICK_GAP = 8;
const TICK_WIDTH = 3;
const GHOST_TICKS = 24;

// class lists and drawing tokens for the ruler
const FADE_MASK =
  "linear-gradient(to right, transparent 0, black 22%, black 78%, transparent 100%)";
const TRACK_CLASS =
  "relative h-[40px] w-full touch-none select-none overflow-hidden rounded-[6px] outline-none focus-visible:ring-2 focus-visible:ring-text-primary/30";
const GRAB_CLASS = "cursor-grab";
const GRABBING_CLASS = "cursor-grabbing";
const ARROW_CLASS =
  "absolute left-1/2 top-0 h-[12px] w-[16px] -translate-x-1/2 text-text-primary opacity-45";
const ARROW_VIEW_BOX = "0 0 16 12";
const ARROW_PATH = "M2 1.5h12L8 10.5z";
const ARROW_INK = "currentColor";
const ARROW_JOIN = "round";
const STRIP_CLASS = "absolute inset-x-0 bottom-[4px] top-[17px]";
const ROW_CLASS = "absolute bottom-0 left-1/2 flex h-full items-end";
const ROW_ANIMATE_CLASS = "transition-transform duration-200 ease-out";
const TICK_CLASS =
  "h-full w-[3px] shrink-0 rounded-full transition-colors duration-200";
const TICK_ON_CLASS = "bg-text-primary";
const TICK_OFF_CLASS = "bg-text-primary/35";
const SLIDER_ROLE = "slider";
const HIDDEN_ATTR = "true";

function snapValue(
  value: number,
  min: number,
  max: number,
  step: number,
): number {
  const stepped = Math.round((value - min) / step) * step + min;
  return Math.min(max, Math.max(min, Number(stepped.toFixed(3))));
}

function keyDelta(key: string, step: number): number {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return step;
    case "ArrowLeft":
    case "ArrowDown":
      return -step;
    default:
      return 0;
  }
}

export function TickRuler({
  value,
  min,
  max,
  step,
  ariaLabel,
  valueText,
  onChange,
}: TickRulerProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragOriginRef = useRef<{ x: number; value: number } | null>(null);
  const tickCount = Math.round((max - min) / step) + 1;
  const currentIndex = Math.round((value - min) / step);

  const applyValue = (next: number) => {
    const snapped = snapValue(next, min, max, step);
    if (snapped !== value) onChange(snapped);
  };

  const nudge = (direction: number) => applyValue(value + direction * step);

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOriginRef.current = { x: event.clientX, value };
    setIsDragging(true);
  };

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin) return;
    const tickDistance = (origin.x - event.clientX) / TICK_GAP;
    applyValue(origin.value + tickDistance * step);
  };

  const endDrag = () => {
    dragOriginRef.current = null;
    setIsDragging(false);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const delta = keyDelta(event.key, step);
    if (!delta) return;
    event.preventDefault();
    applyValue(value + delta);
  };

  const rowStyle = {
    gap: TICK_GAP - TICK_WIDTH,
    transform: `translateX(${-(currentIndex + GHOST_TICKS) * TICK_GAP - TICK_WIDTH / 2}px)`,
  };

  return (
    <div
      role={SLIDER_ROLE}
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onWheel={(event) => nudge(event.deltaY < 0 ? 1 : -1)}
      onKeyDown={handleKeyDown}
      className={cn(TRACK_CLASS, isDragging ? GRABBING_CLASS : GRAB_CLASS)}
    >
      <svg
        aria-hidden={HIDDEN_ATTR}
        viewBox={ARROW_VIEW_BOX}
        className={ARROW_CLASS}
      >
        <path
          d={ARROW_PATH}
          fill={ARROW_INK}
          stroke={ARROW_INK}
          strokeWidth={2.5}
          strokeLinejoin={ARROW_JOIN}
        />
      </svg>
      <div
        className={STRIP_CLASS}
        style={{ maskImage: FADE_MASK, WebkitMaskImage: FADE_MASK }}
      >
        <div
          className={cn(ROW_CLASS, !isDragging && ROW_ANIMATE_CLASS)}
          style={rowStyle}
        >
          {Array.from(
            { length: tickCount + GHOST_TICKS * 2 },
            (_, position) => {
              const tickIndex = position - GHOST_TICKS;
              return (
                <span
                  key={position}
                  className={cn(
                    TICK_CLASS,
                    tickIndex === currentIndex ? TICK_ON_CLASS : TICK_OFF_CLASS,
                  )}
                />
              );
            },
          )}
        </div>
      </div>
    </div>
  );
}
