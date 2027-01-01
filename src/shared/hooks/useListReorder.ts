import { useCallback, useEffect, useRef, useState } from "react";

export interface UseListReorderOptions<T> {
  items: T[];
  scrollContainerRef: React.RefObject<HTMLElement | null>;
  listContainerRef?: React.RefObject<HTMLElement | null>;
  itemHeight?: number;
  onReorder: (fromIndex: number, toIndex: number, item: T) => void;
  edgeThreshold?: number;
  maxScrollSpeed?: number;
}

export interface UseListReorderReturn<T> {
  isDragging: boolean;
  dragIndex: number | null;
  dropIndex: number | null;
  draggedItem: T | null;
  pointerPos: { x: number; y: number };
  grabOffset: { x: number; y: number };
  itemWidth: number;
  handleCardGrab: (
    index: number,
    item: T,
    e: React.PointerEvent<HTMLDivElement>,
  ) => void;
}

declare global {
  interface Window {
    __airWasDragging?: boolean;
  }
}

const DRAG_THRESHOLD = 6;
const CLICK_MUTE_MS = 400;
const INTERACTIVE_SELECTOR =
  "button, a, [role='menuitem'], [data-prevent-drag]";
const REORDER_ITEM_SELECTOR = "[data-reorder-item]";

interface GestureState {
  isDragging: boolean;
  dragIndex: number | null;
  dropIndex: number | null;
  draggedItem: unknown;
  pointerX: number;
  pointerY: number;
}

function emptyGesture(): GestureState {
  return {
    isDragging: false,
    dragIndex: null,
    dropIndex: null,
    draggedItem: null,
    pointerX: 0,
    pointerY: 0,
  };
}

function edgeScrollStep(
  pointerY: number,
  box: DOMRect,
  edgeThreshold: number,
  maxSpeed: number,
): number {
  const topEdge = box.top + edgeThreshold;
  if (pointerY < topEdge) {
    const ratio = Math.min(edgeThreshold, topEdge - pointerY) / edgeThreshold;
    return -Math.round(ratio * ratio * maxSpeed + 2);
  }
  const bottomEdge = box.bottom - edgeThreshold;
  if (pointerY > bottomEdge) {
    const ratio =
      Math.min(edgeThreshold, pointerY - bottomEdge) / edgeThreshold;
    return Math.round(ratio * ratio * maxSpeed + 2);
  }
  return 0;
}

export function useListReorder<T>({
  items,
  scrollContainerRef,
  listContainerRef,
  itemHeight = 64,
  onReorder,
  edgeThreshold = 75,
  maxScrollSpeed = 20,
}: UseListReorderOptions<T>): UseListReorderReturn<T> {
  const [isDragging, setDragging] = useState(false);
  const [dragIndex, setDraggingIndex] = useState<number | null>(null);
  const [dropIndex, setDropSlot] = useState<number | null>(null);
  const [draggedItem, setDraggedItem] = useState<T | null>(null);
  const [pointerPos, setPointerPos] = useState({ x: 0, y: 0 });
  const [grabOffset, setGrabOffset] = useState({ x: 0, y: 0 });
  const [itemWidth, setItemWidth] = useState(300);

  const gestureRef = useRef<GestureState>(emptyGesture());
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;
  const autoScrollRafRef = useRef<number | null>(null);

  const dropSlotFor = useCallback(
    (clientY: number, currentDrop: number | null): number => {
      const total = itemsRef.current.length;
      if (total <= 1) return 0;
      const scroller = scrollContainerRef.current;
      if (!scroller) return currentDrop ?? 0;
      const target = listContainerRef?.current ?? scroller;
      const rect = target.getBoundingClientRect();
      const relativeY = clientY - rect.top;
      const rowHeight = itemHeight || 64;
      const slot = Math.max(
        0,
        Math.min(total - 1, Math.floor(relativeY / rowHeight)),
      );
      if (currentDrop === null) return slot;
      const progress = (relativeY - slot * rowHeight) / rowHeight;
      if (slot > currentDrop && progress < 0.25) return currentDrop;
      if (slot < currentDrop && progress > 0.75) return currentDrop;
      return slot;
    },
    [itemHeight, listContainerRef, scrollContainerRef],
  );

  const haltAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
  }, []);

  const beginAutoScroll = useCallback(() => {
    const gesture = gestureRef.current;
    const tick = (): void => {
      if (!gesture.isDragging) return;
      const scroller = scrollContainerRef.current;
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        const delta = edgeScrollStep(
          gesture.pointerY,
          box,
          edgeThreshold,
          maxScrollSpeed,
        );
        if (delta !== 0) {
          scroller.scrollTop += delta;
          const next = dropSlotFor(gesture.pointerY, gesture.dropIndex);
          if (next !== gesture.dropIndex) {
            gesture.dropIndex = next;
            setDropSlot(next);
          }
        }
      }
      autoScrollRafRef.current = requestAnimationFrame(tick);
    };
    autoScrollRafRef.current = requestAnimationFrame(tick);
  }, [dropSlotFor, edgeThreshold, maxScrollSpeed, scrollContainerRef]);

  const handleCardGrab = useCallback(
    (index: number, item: T, e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement).closest(INTERACTIVE_SELECTOR)) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const cardEl =
        (e.currentTarget.closest(
          REORDER_ITEM_SELECTOR,
        ) as HTMLElement | null) ?? e.currentTarget;
      const cardRect = cardEl.getBoundingClientRect();
      const gesture = gestureRef.current;
      let activated = false;

      const beginDrag = (): void => {
        activated = true;
        gesture.isDragging = true;
        gesture.dragIndex = index;
        gesture.dropIndex = index;
        gesture.draggedItem = item;
        if (typeof window !== "undefined") window.__airWasDragging = true;
        setDragging(true);
        setDraggingIndex(index);
        setDropSlot(index);
        setDraggedItem(item);
        setGrabOffset({ x: startX - cardRect.left, y: startY - cardRect.top });
        setItemWidth(cardRect.width);
        document.body.style.cursor = "grabbing";
        document.body.style.userSelect = "none";
        beginAutoScroll();
      };

      const onMove = (moveEvent: PointerEvent): void => {
        const x = moveEvent.clientX;
        const y = moveEvent.clientY;
        if (!activated) {
          if (Math.hypot(x - startX, y - startY) < DRAG_THRESHOLD) return;
          beginDrag();
        }
        gesture.pointerX = x;
        gesture.pointerY = y;
        setPointerPos({ x, y });
        const next = dropSlotFor(y, gesture.dropIndex);
        if (next !== gesture.dropIndex) {
          gesture.dropIndex = next;
          setDropSlot(next);
        }
      };

      const onRelease = (): void => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onRelease);
        window.removeEventListener("pointercancel", onRelease);
        haltAutoScroll();
        document.body.style.cursor = "";
        document.body.style.userSelect = "";

        if (activated) {
          const from = gesture.dragIndex;
          const to = gesture.dropIndex;
          const moving = gesture.draggedItem as T | null;
          if (from !== null && to !== null && from !== to && moving !== null) {
            onReorderRef.current(from, to, moving);
          }
          const muteClick = (clickEvent: MouseEvent): void => {
            clickEvent.stopPropagation();
            clickEvent.stopImmediatePropagation();
            clickEvent.preventDefault();
          };
          window.addEventListener("click", muteClick, {
            capture: true,
            once: true,
          });
          setTimeout(() => {
            window.removeEventListener("click", muteClick, true);
            if (typeof window !== "undefined") window.__airWasDragging = false;
          }, CLICK_MUTE_MS);
        }

        activated = false;
        Object.assign(gesture, emptyGesture());
        setDragging(false);
        setDraggingIndex(null);
        setDropSlot(null);
        setDraggedItem(null);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onRelease);
      window.addEventListener("pointercancel", onRelease);
    },
    [dropSlotFor, beginAutoScroll, haltAutoScroll],
  );

  useEffect(() => {
    return () => {
      haltAutoScroll();
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [haltAutoScroll]);

  return {
    isDragging,
    dragIndex,
    dropIndex,
    draggedItem,
    pointerPos,
    grabOffset,
    itemWidth,
    handleCardGrab,
  };
}
