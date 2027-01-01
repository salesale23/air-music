import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { MouseEvent, MouseEventHandler, RefObject } from "react";
import { isLowQualityMode } from "@/shared/lib/lowQuality";

export interface HorizontalScrollOptions {
  dragCursor?: string;
  wheelMultiplier?: number;
}

export interface HorizontalScrollHandlers {
  onMouseDown: MouseEventHandler<HTMLDivElement>;
  onClickCapture: MouseEventHandler<HTMLDivElement>;
  onDragStart: (event: React.DragEvent) => void;
}

export interface UseHorizontalScrollResult {
  scrollRef: RefObject<HTMLDivElement | null>;
  canScrollLeft: boolean;
  canScrollRight: boolean;
  showLeftShadow: boolean;
  showRightShadow: boolean;
  scrollPrev: () => void;
  scrollNext: () => void;
  handlers: HorizontalScrollHandlers;
}

const DRAG_ACTIVATION_PX = 5;
const CLICK_SUPPRESSION_MS = 50;
const SAMPLE_WINDOW_MS = 100;
const INERTIA_SAMPLE_MS = 120;
const MAX_INERTIA_VELOCITY = 3.0;
const MIN_INERTIA_VELOCITY = 0.15;
const FRICTION = 0.94;

interface PointerSample {
  x: number;
  time: number;
}

interface DragState {
  down: boolean;
  dragged: boolean;
  suppressClick: boolean;
  startX: number;
  startScrollLeft: number;
  samples: PointerSample[];
}

function createDragState(): DragState {
  return { down: false, dragged: false, suppressClick: false, startX: 0, startScrollLeft: 0, samples: [] };
}

export function useHorizontalScroll(options: HorizontalScrollOptions = {}): UseHorizontalScrollResult {
  const { dragCursor = "grabbing" } = options;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showLeftShadow, setShowLeftShadow] = useState(false);
  const [showRightShadow, setShowRightShadow] = useState(false);
  const dragRef = useRef<DragState>(createDragState());
  const animIdRef = useRef<number | null>(null);

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setShowLeftShadow(el.scrollLeft > 1);
    setShowRightShadow(Math.ceil(el.scrollLeft + el.clientWidth) < el.scrollWidth - 1);
  }, []);

  const pageBy = useCallback((direction: 1 | -1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(el.clientWidth * 0.75, 200);
    el.scrollBy({
      left: direction * step,
      behavior: isLowQualityMode() ? "auto" : "smooth",
    });
  }, []);
  const scrollPrev = useCallback(() => pageBy(-1), [pageBy]);
  const scrollNext = useCallback(() => pageBy(1), [pageBy]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    checkScroll();
    el.addEventListener("scroll", checkScroll, { passive: true });
    window.addEventListener("resize", checkScroll);
    const resizeObserver = new ResizeObserver(checkScroll);
    resizeObserver.observe(el);
    return () => {
      el.removeEventListener("scroll", checkScroll);
      window.removeEventListener("resize", checkScroll);
      resizeObserver.disconnect();
    };
  }, [checkScroll]);

  const stopInertia = useCallback(() => {
    if (animIdRef.current !== null) {
      cancelAnimationFrame(animIdRef.current);
      animIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      stopInertia();
    };
  }, [stopInertia]);

  const clearDragChrome = useCallback((el: HTMLDivElement | null) => {
    document.body.style.removeProperty("cursor");
    document.body.style.removeProperty("user-select");
    el?.style.removeProperty("cursor");
  }, []);

  const startInertia = useCallback((el: HTMLDivElement): void => {
    if (isLowQualityMode()) return;
    const drag = dragRef.current;
    if (drag.samples.length < 2) return;
    const now = performance.now();
    const recent = drag.samples.filter((sample) => now - sample.time <= INERTIA_SAMPLE_MS);
    if (recent.length < 2) return;
    const first = recent[0]!;
    const last = recent[recent.length - 1]!;
    const dt = last.time - first.time;
    if (dt <= 10) return;
    let velocity = Math.max(-MAX_INERTIA_VELOCITY, Math.min(MAX_INERTIA_VELOCITY, (last.x - first.x) / dt));
    if (Math.abs(velocity) <= MIN_INERTIA_VELOCITY) return;

    let lastTime = performance.now();
    const tick = (): void => {
      if (isLowQualityMode()) {
        animIdRef.current = null;
        return;
      }
      const currentTime = performance.now();
      const elapsed = Math.min(currentTime - lastTime, 32);
      lastTime = currentTime;
      velocity *= Math.pow(FRICTION, elapsed / 16.67);
      if (Math.abs(velocity) < 0.02) {
        animIdRef.current = null;
        return;
      }
      el.scrollLeft -= velocity * elapsed;
      if (el.scrollLeft <= 0 || Math.ceil(el.scrollLeft + el.clientWidth) >= el.scrollWidth) {
        animIdRef.current = null;
        return;
      }
      animIdRef.current = requestAnimationFrame(tick);
    };
    animIdRef.current = requestAnimationFrame(tick);
  }, []);

  const onMouseDown = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const el = scrollRef.current;
      if (!el) return;

      if (animIdRef.current !== null) {
        stopInertia();
        dragRef.current.suppressClick = true;
      }

      const drag = dragRef.current;
      drag.down = true;
      drag.dragged = false;
      drag.startX = event.pageX;
      drag.startScrollLeft = el.scrollLeft;
      drag.samples = [{ x: event.pageX, time: performance.now() }];

      const onWindowMouseMove = (moveEvent: globalThis.MouseEvent): void => {
        if (!drag.down) return;
        const delta = moveEvent.pageX - drag.startX;
        if (!drag.dragged && Math.abs(delta) > DRAG_ACTIVATION_PX) {
          drag.dragged = true;
          el.style.cursor = dragCursor;
          document.body.style.cursor = dragCursor;
          document.body.style.userSelect = "none";
        }
        if (drag.dragged) {
          el.scrollLeft = drag.startScrollLeft - delta;
          const now = performance.now();
          drag.samples = drag.samples.filter((sample) => now - sample.time <= SAMPLE_WINDOW_MS);
          drag.samples.push({ x: moveEvent.pageX, time: now });
        }
      };

      const onWindowMouseUp = (): void => {
        if (!drag.down) return;
        drag.down = false;
        window.removeEventListener("mousemove", onWindowMouseMove);
        window.removeEventListener("mouseup", onWindowMouseUp);
        clearDragChrome(el);
        if (drag.dragged) {
          drag.suppressClick = true;
          drag.dragged = false;
          window.setTimeout(() => {
            drag.suppressClick = false;
          }, CLICK_SUPPRESSION_MS);
          startInertia(el);
        }
      };

      window.addEventListener("mousemove", onWindowMouseMove);
      window.addEventListener("mouseup", onWindowMouseUp);
    },
    [dragCursor, clearDragChrome, startInertia, stopInertia],
  );

  const onClickCapture = useCallback((event: MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current.suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
    dragRef.current.suppressClick = false;
  }, []);

  const onDragStart = useCallback((event: React.DragEvent) => {
    event.preventDefault();
  }, []);

  return {
    scrollRef,
    canScrollLeft: showLeftShadow,
    canScrollRight: showRightShadow,
    showLeftShadow,
    showRightShadow,
    scrollPrev,
    scrollNext,
    handlers: { onMouseDown, onClickCapture, onDragStart },
  };
}

export default useHorizontalScroll;