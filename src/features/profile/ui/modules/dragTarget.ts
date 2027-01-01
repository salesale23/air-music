import {
  MODULE_COLUMNS,
  insertBefore,
  isHidden,
  moveToColumnEnd,
  swapModules,
  type ModuleLayout,
} from "../../lib/moduleLayout";
import { boxOf, inside, type Box } from "./dragMotion";
import type { DragState } from "./dragState";

export interface DragTarget {
  id: string;
  layout: ModuleLayout;
  swappedWith: string | null;
}

/** everything a drop test needs about the pointer, read once per move */
interface DropProbe {
  dragged: string;
  x: number;
  y: number;
  start: ModuleLayout;
  current: ModuleLayout;
  swappedWith: string | null;
  cards: Map<string, HTMLElement>;
  width: number;
  hiddenZone: Box | null;
}

const HIDDEN_ZONE_SELECTOR = "[data-hidden-modules]";

export function pointerOver(
  state: DragState,
  current: ModuleLayout,
  cards: Map<string, HTMLElement>,
  container: HTMLElement | null,
): DropProbe {
  const zone = container?.querySelector<HTMLElement>(HIDDEN_ZONE_SELECTOR);
  return {
    dragged: state.key,
    x: state.x,
    y: state.y,
    start: state.start,
    current,
    swappedWith: state.swappedWith,
    cards,
    width: container?.offsetWidth ?? 0,
    hiddenZone: zone ? boxOf(zone) : null,
  };
}

/** the first other card under the pointer, if any */
function cardAtPoint(probe: DropProbe): string | null {
  for (const [key, el] of probe.cards) {
    if (key === probe.dragged) continue;
    if (inside(boxOf(el), probe.x, probe.y)) return key;
  }
  return null;
}

/** the pointer still rests on the card being dragged: nothing to target */
function onOwnCard(probe: DropProbe): boolean {
  const own = probe.cards.get(probe.dragged);
  if (!own) return false;
  return inside(boxOf(own), probe.x, probe.y);
}

/** the layout column under the pointer, numbered from offset, or null outside the cards row */
function columnAt(probe: DropProbe, offset: number): number | null {
  const column = Math.floor(probe.x / (probe.width / MODULE_COLUMNS));
  const outside = column < 0 || column >= MODULE_COLUMNS;
  return outside ? null : offset + column;
}

/** whether the pointer sits below every other card of that column */
function underColumn(probe: DropProbe, column: number): boolean {
  const bottom = probe.current[column].reduce((lowest, key) => {
    if (key === probe.dragged) return lowest;
    const el = probe.cards.get(key);
    if (!el) return lowest;
    return Math.max(lowest, boxOf(el).bottom);
  }, 0);
  return probe.y > bottom;
}

/**
 * The end-of-column target wearing the id column-N: the hidden-modules zone while the pointer
 * is in it, otherwise the end of the column the pointer is below.
 */
function tailColumn(probe: DropProbe): number | null {
  const zone = probe.hiddenZone;
  const overZone = Boolean(zone && inside(zone, probe.x, probe.y));
  if (overZone) {
    const hidden = columnAt(probe, MODULE_COLUMNS);
    if (hidden === null) return null;
    // a visible card dropped on the zone always hides; one already hidden must go below it
    if (!isHidden(probe.current, probe.dragged)) return hidden;
    return underColumn(probe, hidden) ? hidden : null;
  }
  if (zone && probe.y >= zone.top) return null;
  const column = columnAt(probe, 0);
  if (column === null || !underColumn(probe, column)) return null;
  return column;
}

function targetForCard(probe: DropProbe, card: string): DragTarget {
  // crossing between the visible cards and the hidden zone inserts rather than swaps
  const cardWasHidden = isHidden(probe.start, probe.dragged);
  if (cardWasHidden !== isHidden(probe.start, card)) {
    return {
      id: card,
      layout: insertBefore(probe.start, probe.dragged, card),
      swappedWith: null,
    };
  }
  // hovering the card swapped with returns to the layout the drag began with
  if (card === probe.swappedWith) {
    return { id: card, layout: probe.start, swappedWith: null };
  }
  return {
    id: card,
    layout: swapModules(probe.start, probe.dragged, card),
    swappedWith: card,
  };
}

export function findDragTarget(probe: DropProbe): DragTarget | null {
  if (onOwnCard(probe)) return null;
  const card = cardAtPoint(probe);
  if (card) return targetForCard(probe, card);
  const column = tailColumn(probe);
  if (column === null) return null;
  return {
    id: `column-${column}`,
    layout: moveToColumnEnd(probe.start, probe.dragged, column),
    swappedWith: null,
  };
}
