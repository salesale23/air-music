import type { PointerEvent as ReactPointerEvent } from "react";
import type { ModuleLayout } from "../../lib/moduleLayout";
import { DRAG_THRESHOLD } from "./dragMotion";
import type { DragTarget } from "./dragTarget";

export interface DragState {
  key: string;
  pointerId: number;
  /** where on the screen the press began, for the travel that starts the drag */
  startX: number;
  startY: number;
  /** the point grabbed inside the card, so it stays under the pointer while lifted */
  grabX: number;
  grabY: number;
  /** the pointer in the container's coordinates */
  x: number;
  y: number;
  active: boolean;
  start: ModuleLayout;
  latest: ModuleLayout;
  swappedWith: string | null;
  hovered: string | null;
  pending: { target: DragTarget; timer: number } | null;
}

/** the pointer relative to the container's own top left corner */
function pointerInContainer(
  clientX: number,
  clientY: number,
  container: HTMLElement,
): { x: number; y: number } {
  const bounds = container.getBoundingClientRect();
  return { x: clientX - bounds.left, y: clientY - bounds.top };
}

export function createDragState(
  key: string,
  event: ReactPointerEvent<HTMLElement>,
  card: HTMLElement,
  container: HTMLElement,
  layout: ModuleLayout,
): DragState {
  const point = pointerInContainer(event.clientX, event.clientY, container);
  return {
    key,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    grabX: point.x - card.offsetLeft,
    grabY: point.y - card.offsetTop,
    x: point.x,
    y: point.y,
    active: false,
    start: layout,
    latest: layout,
    swappedWith: null,
    hovered: null,
    pending: null,
  };
}

/** moves the state to the pointer; returns whether the press has travelled far enough to be a drag */
export function trackPointer(
  state: DragState,
  event: PointerEvent,
  container: HTMLElement,
): boolean {
  const point = pointerInContainer(event.clientX, event.clientY, container);
  state.x = point.x;
  state.y = point.y;
  if (state.active) return true;
  const travelX = event.clientX - state.startX;
  const travelY = event.clientY - state.startY;
  state.active = Math.hypot(travelX, travelY) >= DRAG_THRESHOLD;
  return state.active;
}
