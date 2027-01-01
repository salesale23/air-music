import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";

// the pointer is settled when it moves slower than this (px per ms)
const SETTLED_SPEED_PX_PER_MS = 0.25;
// ...or stands still this long
const STOPPED_AFTER_MS = 50;

export interface HoverIntent {
  hovered: boolean;
  setHovered: (value: boolean) => void;
  cancelIntent: () => void;
  settle: () => void;
  onPointerEnter: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
}

/**
 * Hover intent for a pill that swaps its text on hover: the hover state only
 * shows once the pointer has settled (stands still or slows down), so a cursor
 * just passing over does not flash the action label.
 */
export function useHoverIntent(): HoverIntent {
  const [hovered, setHovered] = useState(false);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMove = useRef({ x: 0, y: 0, t: 0 });

  const cancelIntent = () => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTimer.current = null;
  };

  const settle = () => {
    cancelIntent();
    setHovered(true);
  };

  const track = (x: number, y: number, t: number) => {
    lastMove.current = { x, y, t };
    cancelIntent();
    stopTimer.current = setTimeout(settle, STOPPED_AFTER_MS);
  };

  useEffect(() => cancelIntent, []);

  return {
    hovered,
    setHovered,
    cancelIntent,
    settle,
    onPointerEnter: (event) =>
      track(event.clientX, event.clientY, event.timeStamp),
    onPointerMove: (event) => {
      if (hovered) return;
      const last = lastMove.current;
      const speed =
        Math.hypot(event.clientX - last.x, event.clientY - last.y) /
        Math.max(event.timeStamp - last.t, 1);
      if (speed < SETTLED_SPEED_PX_PER_MS) {
        settle();
        return;
      }
      track(event.clientX, event.clientY, event.timeStamp);
    },
  };
}

/** a counter that bumps whenever `value` changes: the key of a swapping text slice */
export function useSwapKey<T>(value: T): number {
  const [swap, setSwap] = useState({ value, key: 0 });
  if (swap.value !== value) setSwap({ value, key: swap.key + 1 });
  return swap.key;
}
