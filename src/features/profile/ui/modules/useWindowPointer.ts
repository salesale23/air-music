import { useEffect as useEff, type RefObject as ObjectRef } from "react";
import type { DragState as DragModel } from "./dragState";

type PointerListener = (event: PointerEvent) => void;
type TrackedEvent = "pointerup" | "pointermove" | "pointercancel";

const EVENT_NAMES: TrackedEvent[] = [
  "pointermove",
  "pointerup",
  "pointercancel",
];

/**
 * tracks a single drag at window level: moves and releases only count for the pointer that
 * began it, so another finger or a hovering mouse can neither steer nor end it.
 */
export function useWindowPointer(
  dragRef: ObjectRef<DragModel | null>,
  onMove: (state: DragModel, event: PointerEvent) => void,
  onUp: () => void,
) {
  useEff(() => {
    const handlers: Record<TrackedEvent, PointerListener> = {
      pointermove: (event) => {
        const state = dragRef.current;
        if (state && event.pointerId === state.pointerId) onMove(state, event);
      },
      pointerup: (event) => {
        if (event.pointerId === dragRef.current?.pointerId) onUp();
      },
      pointercancel: (event) => {
        if (event.pointerId === dragRef.current?.pointerId) onUp();
      },
    };
    for (const type of EVENT_NAMES) {
      window.addEventListener(type, handlers[type]);
    }
    return () => {
      for (const type of EVENT_NAMES) {
        window.removeEventListener(type, handlers[type]);
      }
    };
  }, [dragRef, onMove, onUp]);
}
