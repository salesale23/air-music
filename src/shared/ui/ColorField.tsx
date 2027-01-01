import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { hexToHsv, hsvToHex, type Hsv } from "@/shared/lib/hsvColor";

const KNOB_SIZE = 18;
const FULL_HUE = 360;
const HUE_RAMP =
  "linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)";
const WHITE_FADE = "linear-gradient(180deg, rgba(255,255,255,0), #ffffff)";
const KNOB_SHADOW = "0 0 0 3px #ffffff, 0 2px 6px rgba(0, 0, 0, 0.45)";

export interface ColorFieldProps {
  value: string;
  onChange: (hex: string) => void;
  label: string;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

interface Nudge {
  dh: number;
  ds: number;
}

/** hue/saturation change for an arrow key: fine steps, or coarse ones with Shift held */
function arrowNudge(key: string, coarse: boolean): Nudge | null {
  const hue = coarse ? 20 : 6;
  const sat = coarse ? 0.1 : 0.02;
  switch (key) {
    case "ArrowLeft":
      return { dh: -hue, ds: 0 };
    case "ArrowRight":
      return { dh: hue, ds: 0 };
    case "ArrowUp":
      return { dh: 0, ds: sat };
    case "ArrowDown":
      return { dh: 0, ds: -sat };
    default:
      return null;
  }
}

export default function ColorField({
  value,
  onChange,
  label,
}: ColorFieldProps) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const fieldRef = useRef<HTMLDivElement>(null);
  const hsvRef = useRef(hsv);
  hsvRef.current = hsv;

  // follow the value when it was changed from outside (a text field, a preset)
  useEffect(() => {
    if (hsvToHex(hsvRef.current) !== value.toUpperCase()) {
      setHsv(hexToHsv(value));
    }
  }, [value]);

  const commit = useCallback(
    (next: Hsv) => {
      setHsv(next);
      onChange(hsvToHex(next));
    },
    [onChange],
  );

  const pick = (clientX: number, clientY: number) => {
    const rect = fieldRef.current?.getBoundingClientRect();
    if (!rect) return;
    commit({
      h: clamp01((clientX - rect.left) / rect.width) * FULL_HUE,
      s: 1 - clamp01((clientY - rect.top) / rect.height),
      v: 1,
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pick(event.clientX, event.clientY);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      pick(event.clientX, event.clientY);
    }
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const nudge = arrowNudge(event.key, event.shiftKey);
    if (!nudge) return;
    event.preventDefault();
    const { h, s } = hsvRef.current;
    commit({
      h: (h + nudge.dh + FULL_HUE) % FULL_HUE,
      s: clamp01(s + nudge.ds),
      v: 1,
    });
  };

  const swatch = hsvToHex(hsv);
  const inset = KNOB_SIZE / 2;

  return (
    <div className="select-none">
      <div
        ref={fieldRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        className="relative h-[116px] w-full cursor-crosshair touch-none rounded-[10px]"
        style={{ background: `${WHITE_FADE}, ${HUE_RAMP}` }}
      >
        <div
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={360}
          aria-valuenow={Math.round(hsv.h)}
          aria-valuetext={swatch}
          onKeyDown={onKeyDown}
          className="absolute rounded-full outline-none focus-visible:ring-2 focus-visible:ring-text-primary/50"
          style={{
            width: KNOB_SIZE,
            height: KNOB_SIZE,
            left: `calc(${(hsv.h / 360) * 100}% - ${inset}px)`,
            top: `calc(${(1 - hsv.s) * 100}% - ${inset}px)`,
            background: swatch,
            boxShadow: KNOB_SHADOW,
          }}
        />
      </div>
    </div>
  );
}
