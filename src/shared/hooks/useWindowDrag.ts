import { useEffect } from "react";

export interface WindowDragOptions {
  topAreaHeight?: number;
  dragThreshold?: number;
  ignoreSelector?: string;
  enableDoubleClickMaximize?: boolean;
}

export const DEFAULT_WINDOW_DRAG_IGNORE_SELECTOR = [
  "button",
  "a",
  "input",
  "textarea",
  "select",
  "label",
  "[role='button']",
  "[role='tab']",
  "[role='menuitem']",
  "[role='slider']",
  "[role='switch']",
  "[role='checkbox']",
  "[role='radio']",
  "[role='option']",
  "[data-no-window-drag]",
  "[data-dialog-container]",
  "[data-dropdown-menu]",
  ".no-drag",
].join(", ");

const RECENT_DRAG_WINDOW_MS = 350;

let lastWindowDragTime = 0;

export function isWindowDraggingActive(): boolean {
  return Date.now() - lastWindowDragTime < RECENT_DRAG_WINDOW_MS;
}

export function resetWindowDragTimeForTests(): void {
  lastWindowDragTime = 0;
}

interface PointerDragState {
  down: boolean;
  dragging: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
}

/**
 * Frameless window dragging, shared by every desktop platform.
 *
 * A press in the top strip (clientY <= topAreaHeight) or on a [data-window-drag]
 * element that is not interactive becomes a drag once the pointer travels past
 * dragThreshold. The main process then performs the move: window.airElectron.dragStart
 * reaches window:drag-start, which starts the OS move loop (native window move drag on
 * Windows and macOS, GTK begin_move_drag on Linux). WebKitGTK ignores CSS app-region,
 * so Linux uses this pointer path instead of -webkit-app-region.
 */
export function useWindowDrag({
  topAreaHeight = 32,
  dragThreshold = 5,
  ignoreSelector = DEFAULT_WINDOW_DRAG_IGNORE_SELECTOR,
  enableDoubleClickMaximize = true,
}: WindowDragOptions = {}) {
  useEffect(() => {
    const drag: PointerDragState = { down: false, dragging: false, startX: 0, startY: 0, lastX: 0, lastY: 0 };

    const isInteractive = (target: HTMLElement | null): boolean => Boolean(target?.closest(ignoreSelector));
    const isInDraggableRegion = (target: HTMLElement | null, clientY: number): boolean =>
      clientY <= topAreaHeight || Boolean(target?.closest("[data-window-drag]"));

    const markDragActivity = (): void => {
      lastWindowDragTime = Date.now();
    };

    const handlePointerMove = (e: PointerEvent): void => {
      if (!drag.down) return;
      if (!drag.dragging) {
        if (Math.hypot(e.screenX - drag.startX, e.screenY - drag.startY) < dragThreshold) return;
        drag.dragging = true;
        window.airElectron?.dragStart?.();
      }
      const deltaX = e.screenX - drag.lastX;
      const deltaY = e.screenY - drag.lastY;
      drag.lastX = e.screenX;
      drag.lastY = e.screenY;
      if (deltaX !== 0 || deltaY !== 0) {
        markDragActivity();
        window.airElectron?.dragMove(deltaX, deltaY);
      }
    };

    const detachPointerDrag = (): void => {
      window.removeEventListener("pointermove", handlePointerMove, { capture: true });
      window.removeEventListener("pointerup", handlePointerUp, { capture: true });
      window.removeEventListener("pointercancel", handlePointerUp, { capture: true });
    };

    const handlePointerUp = (): void => {
      if (drag.dragging) {
        markDragActivity();
        window.airElectron?.dragEnd?.();
      }
      detachPointerDrag();
      drag.down = false;
      drag.dragging = false;
    };

    const handlePointerDown = (e: PointerEvent): void => {
      if (e.button !== 0) return;
      if (e.pointerType && e.pointerType !== "mouse") return;
      const target = e.target as HTMLElement | null;
      if (!isInDraggableRegion(target, e.clientY)) return;
      if (isInteractive(target)) return;
      drag.down = true;
      drag.dragging = false;
      drag.startX = e.screenX;
      drag.startY = e.screenY;
      drag.lastX = e.screenX;
      drag.lastY = e.screenY;
      markDragActivity();
      window.addEventListener("pointermove", handlePointerMove, { capture: true });
      window.addEventListener("pointerup", handlePointerUp, { capture: true });
      window.addEventListener("pointercancel", handlePointerUp, { capture: true });
    };

    const handleDoubleClick = (e: MouseEvent): void => {
      if (!enableDoubleClickMaximize) return;
      if (e.button !== 0) return;
      if (isWindowDraggingActive()) return;
      const target = e.target as HTMLElement | null;
      if (!isInDraggableRegion(target, e.clientY)) return;
      if (isInteractive(target)) return;
      window.airElectron?.toggleMaximize();
    };

    window.addEventListener("pointerdown", handlePointerDown, { capture: true });
    window.addEventListener("dblclick", handleDoubleClick, { capture: true });

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown, { capture: true });
      window.removeEventListener("dblclick", handleDoubleClick, { capture: true });
      detachPointerDrag();
    };
  }, [topAreaHeight, dragThreshold, ignoreSelector, enableDoubleClickMaximize]);
}

export default useWindowDrag;
