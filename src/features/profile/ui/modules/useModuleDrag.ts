import {
  useCallback as useCb,
  useLayoutEffect as useLayout,
  useRef as useBox,
  useState as useS,
  type PointerEvent as ReactPointerEvt,
} from "react";
import {
  sameLayout as sameOrder,
  type ModuleLayout as Layout,
} from "../../lib/moduleLayout";
import {
  HOVER_DELAY_MS as HOVER_PAUSE_MS,
  boxOf as boxFor,
  glideMoved as slideCards,
  landFrom as settleAt,
  liftTo as raiseTo,
  swallowNextClick as eatNextClick,
  type Box as Bounds,
} from "./dragMotion";
import {
  createDragState as buildDragState,
  trackPointer as moveDragPointer,
  type DragState as DragModel,
} from "./dragState";
import {
  findDragTarget as locateDropTarget,
  pointerOver as pointerAt,
  type DragTarget as DropTarget,
} from "./dragTarget";
import { useWindowPointer as useWindowEvents } from "./useWindowPointer";

interface DropSpot {
  key: string;
  left: number;
  top: number;
}

function measureCards(cards: Map<string, HTMLElement>): Map<string, Bounds> {
  const measured = new Map<string, Bounds>();
  for (const [key, el] of cards) measured.set(key, boxFor(el));
  return measured;
}

/** top-left of a raised card: keeps the grabbed point directly under the cursor */
function raisedPosition(model: DragModel) {
  return { left: model.x - model.grabX, top: model.y - model.grabY };
}

/**
 * Dragging a module card to a new slot. The arrangement only changes once the card has rested
 * over a target for a moment (HOVER_PAUSE_MS); on release it settles where it was dropped, and
 * the resulting arrangement goes to onPersist whenever it differs from the starting one.
 */
export function useModuleDrag(
  arrangement: Layout,
  writeLayout: (layout: Layout) => void,
  onPersist?: (layout: Layout) => void,
) {
  const rootRef = useBox<HTMLDivElement>(null);
  const cardEls = useBox(new Map<string, HTMLElement>());
  const activeDrag = useBox<DragModel | null>(null);
  /** card bounds captured right before a layout change, used to animate the shift */
  const snapshot = useBox<Map<string, Bounds> | null>(null);
  const pendingLanding = useBox<DropSpot | null>(null);
  const liveLayout = useBox(arrangement);
  liveLayout.current = arrangement;
  const [heldKey, setHeldKey] = useS<string | null>(null);

  const registerCard = useCb(
    (key: string) => (node: HTMLElement | null) => {
      if (node) cardEls.current.set(key, node);
      else cardEls.current.delete(key);
    },
    [],
  );

  const trackHeld = useCb(() => {
    const model = activeDrag.current;
    if (!model?.active) return;
    const node = cardEls.current.get(model.key);
    if (!node) return;
    const pos = raisedPosition(model);
    raiseTo(node, pos.left, pos.top);
  }, []);

  const settleCard = useCb(() => {
    const spot = pendingLanding.current;
    pendingLanding.current = null;
    if (!spot) {
      setHeldKey(null);
      return;
    }
    const node = cardEls.current.get(spot.key);
    if (!node) {
      setHeldKey(null);
      return;
    }
    void settleAt(node, spot.left, spot.top).then(() => setHeldKey(null));
  }, []);

  useLayout(() => {
    const earlier = snapshot.current;
    snapshot.current = null;
    const pinned = activeDrag.current?.key ?? pendingLanding.current?.key;
    if (earlier) slideCards(cardEls.current, earlier, pinned);
    if (pendingLanding.current) settleCard();
    else trackHeld();
  }, [arrangement, trackHeld, settleCard]);

  const shiftLayout = useCb(
    (model: DragModel, drop: DropTarget) => {
      model.pending = null;
      model.swappedWith = drop.swappedWith;
      model.latest = drop.layout;
      if (sameOrder(drop.layout, liveLayout.current)) return;
      snapshot.current = measureCards(cardEls.current);
      writeLayout(drop.layout);
    },
    [writeLayout],
  );

  const considerTarget = useCb(
    (model: DragModel) => {
      const drop = locateDropTarget(
        pointerAt(model, liveLayout.current, cardEls.current, rootRef.current),
      );
      const id = drop ? drop.id : null;
      if (id === model.hovered) return;
      model.hovered = id;
      if (model.pending) clearTimeout(model.pending.timer);
      if (!drop) {
        model.pending = null;
        return;
      }
      model.pending = {
        target: drop,
        timer: window.setTimeout(
          () => shiftLayout(model, drop),
          HOVER_PAUSE_MS,
        ),
      };
    },
    [shiftLayout],
  );

  const completeDrag = useCb(() => {
    const model = activeDrag.current;
    if (model?.pending) {
      clearTimeout(model.pending.timer);
      shiftLayout(model, model.pending.target);
    }
    activeDrag.current = null;
    if (!model?.active) return;
    eatNextClick();
    pendingLanding.current = { key: model.key, ...raisedPosition(model) };
    if (!snapshot.current) settleCard();
    if (!sameOrder(model.start, model.latest)) onPersist?.(model.latest);
  }, [shiftLayout, settleCard, onPersist]);

  const advanceDrag = useCb(
    (model: DragModel, event: PointerEvent) => {
      const host = rootRef.current;
      if (!host || !moveDragPointer(model, event, host)) return;
      setHeldKey(model.key);
      event.preventDefault();
      trackHeld();
      considerTarget(model);
    },
    [trackHeld, considerTarget],
  );
  useWindowEvents(activeDrag, advanceDrag, completeDrag);

  const startDrag = useCb(
    (key: string) => (event: ReactPointerEvt<HTMLElement>) => {
      const node = cardEls.current.get(key);
      const host = rootRef.current;
      if (event.button !== 0 || activeDrag.current || !node || !host) return;
      activeDrag.current = buildDragState(
        key,
        event,
        node,
        host,
        liveLayout.current,
      );
    },
    [],
  );

  return {
    containerRef: rootRef,
    cardRef: registerCard,
    cards: cardEls.current,
    onPointerDown: startDrag,
    draggingKey: heldKey,
    followPointer: trackHeld,
  };
}
