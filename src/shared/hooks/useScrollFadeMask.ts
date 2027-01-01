import { useCallback, useEffect, useState, type RefObject } from "react";
import { scrollFadeMask } from "@/shared/utils/scrollFadeMask";

export interface ScrollFadeMaskOptions {
  /** how many pixels from an edge the fade appears */
  threshold: number;
  /** fade size as a percentage of the box */
  fade: number;
  /** mask shown before the first measurement; undefined leaves the element unmasked */
  initial?: string;
}

/**
 * Keeps a vertical edge-fade mask on a scroll container up to date while it is shown:
 * measures on the next frame, whenever `resync` changes (e.g. new content) and whenever
 * the container resizes. Returns the mask and the measure function (for an onScroll handler).
 */
export function useScrollFadeMask(
  ref: RefObject<HTMLElement | null>,
  enabled: boolean,
  { threshold, fade, initial }: ScrollFadeMaskOptions,
  resync?: unknown,
): readonly [string | undefined, () => void] {
  const [mask, setMask] = useState<string | undefined>(initial);

  const measure = useCallback(() => {
    const el = ref.current;
    if (el) setMask(scrollFadeMask(el, threshold, fade));
  }, [ref, threshold, fade]);

  useEffect(() => {
    if (!enabled) return;
    const frame = requestAnimationFrame(measure);
    const el = ref.current;
    if (!el) return () => cancelAnimationFrame(frame);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [enabled, resync, measure, ref]);

  return [mask, measure] as const;
}
