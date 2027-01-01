import {
  useState,
  useRef,
  useCallback,
  memo,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

export interface SliderProps {
  label?: ReactNode;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  formatValue?: (value: number) => string;
  ariaLabel?: string;
  className?: string;
  showValue?: boolean;
  disabled?: boolean;
}

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function stepPrecision(step: number): number {
  return step.toString().split(".")[1]?.length ?? 0;
}

/** moves a raw value onto the nearest step from `min`, rounded and kept within range */
function snapToStep(
  raw: number,
  min: number,
  max: number,
  step: number,
): number {
  const stepped = Math.round((raw - min) / step) * step + min;
  const rounded = Number(stepped.toFixed(stepPrecision(step)));
  return clamp(rounded, min, max);
}

type KeyIntent = "raise" | "lower" | "first" | "last";

const KEY_INTENTS: Record<string, KeyIntent> = {
  ArrowRight: "raise",
  ArrowUp: "raise",
  ArrowLeft: "lower",
  ArrowDown: "lower",
  Home: "first",
  End: "last",
};

export const Slider = memo(function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  unit = "",
  formatValue,
  ariaLabel,
  className = "",
  showValue = true,
  disabled = false,
}: SliderProps) {
  const [hovered, setHovered] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  const currentValue = dragging && dragValue !== null ? dragValue : value;
  const shownValue = clamp(currentValue, min, max);
  const range = max - min || 1;
  const percentage = clamp(((shownValue - min) / range) * 100, 0, 100);

  const roundToStep = useCallback(
    (val: number): number => snapToStep(val, min, max, step),
    [min, max, step],
  );

  const commit = useCallback(
    (raw: number) => {
      if (disabled) return;
      onChange(roundToStep(raw));
    },
    [disabled, onChange, roundToStep],
  );

  const valueAt = useCallback(
    (clientX: number): number => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return shownValue;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      return roundToStep(min + ratio * (max - min));
    },
    [shownValue, min, max, roundToStep],
  );

  const startDrag = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (disabled || event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      const pointerTarget = event.target as HTMLElement;
      setDragging(true);
      pointerTarget.setPointerCapture?.(event.pointerId);

      const first = valueAt(event.clientX);
      setDragValue(first);
      commit(first);

      const onMove = (moveEvent: PointerEvent) => {
        const next = valueAt(moveEvent.clientX);
        setDragValue(next);
        commit(next);
      };

      const onRelease = (releaseEvent: PointerEvent) => {
        setDragging(false);
        setDragValue(null);
        try {
          pointerTarget.releasePointerCapture?.(releaseEvent.pointerId);
        } catch {
          // the pointer was already released (window lost focus, element unmounted)
        }
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onRelease);
        window.removeEventListener("pointercancel", onRelease);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onRelease);
      window.addEventListener("pointercancel", onRelease);
    },
    [valueAt, commit, disabled],
  );

  const handleKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if (disabled) return;
      const intent = KEY_INTENTS[event.key];
      if (!intent) return;
      event.preventDefault();
      if (intent === "raise") commit(shownValue + step);
      else if (intent === "lower") commit(shownValue - step);
      else if (intent === "first") commit(min);
      else commit(max);
    },
    [shownValue, step, min, max, commit, disabled],
  );

  const active = (hovered || dragging) && !disabled;
  const readout = formatValue
    ? formatValue(shownValue)
    : `${shownValue}${unit}`;

  return (
    <div
      className={`group relative flex h-[28px] items-center gap-[12px] select-none ${
        disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
      } ${className}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {label && (
        <span className="text-caption font-medium text-text-secondary select-none">
          {label}
        </span>
      )}
      <div
        role="slider"
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={shownValue}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={handleKeyDown}
        onPointerDown={startDrag}
        className="relative flex h-full flex-1 items-center outline-none"
      >
        <div
          ref={trackRef}
          className={`relative h-[6px] w-full rounded-full overflow-hidden transition-colors duration-150 ${
            active ? "bg-black/[0.20] dark:bg-white/[0.24]" : "bg-fill-strong"
          }`}
        >
          <div
            className={`absolute inset-y-0 left-0 rounded-full bg-text-primary transition-[width] ease-out ${
              dragging ? "duration-0" : "duration-100"
            }`}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>

      {showValue && (
        <span className="w-[42px] shrink-0 text-right text-caption font-[500] tabular-nums text-text-tertiary">
          {readout}
        </span>
      )}
    </div>
  );
});

export default Slider;
