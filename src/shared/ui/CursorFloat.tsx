import { useLayoutEffect, useRef, type ReactNode } from "react";
import { motion, useSpring } from "framer-motion";
import { cn } from "@/shared/lib";

interface Point {
  x: number;
  y: number;
}

// where the pointer is, for every floating tooltip at once: one listener for the whole app,
// installed when this module loads so the first hover already knows the position
const cursor: Point = { x: Number.NaN, y: Number.NaN };
const watchers = new Set<() => void>();

if (typeof window !== "undefined") {
  window.addEventListener(
    "pointermove",
    (event) => {
      cursor.x = event.clientX;
      cursor.y = event.clientY;
      watchers.forEach((notify) => notify());
    },
    { passive: true, capture: true },
  );
}

/** Whether the pointer has been seen yet (a tooltip opened by the keyboard may come first). */
export function pointerKnown(): boolean {
  return Number.isFinite(cursor.x) && Number.isFinite(cursor.y);
}

const VIEWPORT_MARGIN = 8;
// the arrow (FloatArrow) sits this far in from the box's corner, its tip right over the pointer
const ARROW_INSET = 14;
// from the pointer to the box's edge; above it leaves room for the arrow's tip, below for the
// cursor's own arrow
const LIFT_ABOVE = 12;
const DROP_BELOW = 24;
// trails the pointer a little, then settles exactly on whole pixels (no blurry text at rest)
const FOLLOW_SPRING = { stiffness: 520, damping: 40, mass: 0.5 };

type HorizontalSide = "left" | "right";
type VerticalSide = "above" | "below";

interface Placement {
  sideX: HorizontalSide;
  sideY: VerticalSide;
  left: number;
  top: number;
}

/**
 * where a box of this size goes next to a point: up and to its left, the arrow over the point;
 * flipped to the right or below where the window has no room, and clamped into it
 */
function positionFor(at: Point, width: number, height: number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let sideX: HorizontalSide = "left";
  let left = at.x + ARROW_INSET - width;
  if (left < VIEWPORT_MARGIN) {
    sideX = "right";
    left = at.x - ARROW_INSET;
  }

  let sideY: VerticalSide = "above";
  let top = at.y - LIFT_ABOVE - height;
  if (top < VIEWPORT_MARGIN) {
    sideY = "below";
    top = at.y + DROP_BELOW;
  }

  const maxLeft = vw - width - VIEWPORT_MARGIN;
  const maxTop = vh - height - VIEWPORT_MARGIN;
  return {
    sideX,
    sideY,
    left: Math.round(Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft)),
    top: Math.round(Math.min(Math.max(top, VIEWPORT_MARGIN), maxTop)),
  };
}

interface CursorFloatProps {
  children: ReactNode;
  /** a fixed point instead of the pointer (a tooltip opened by focus stays at its element) */
  point?: Point | null;
  className?: string;
}

/**
 * A fixed layer that follows the pointer smoothly, up and to the left of it: it appears right by
 * the pointer, then trails it on a spring. Meant for tooltips (with a FloatArrow inside); it never
 * takes pointer events. Which side it took is on `data-side-x` / `data-side-y`.
 */
export function CursorFloat({
  children,
  point = null,
  className,
}: CursorFloatProps) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, FOLLOW_SPRING);
  const y = useSpring(0, FOLLOW_SPRING);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const move = (teleport: boolean) => {
      const at = point ?? (pointerKnown() ? cursor : null);
      if (!at) return;
      const spot = positionFor(at, el.offsetWidth, el.offsetHeight);
      // where the arrow goes (FloatArrow reads these), without a render per move
      el.dataset.sideX = spot.sideX;
      el.dataset.sideY = spot.sideY;
      if (teleport) {
        x.jump(spot.left);
        y.jump(spot.top);
      } else {
        x.set(spot.left);
        y.set(spot.top);
      }
    };

    // appear where the pointer is, no flight in from a corner
    move(true);
    const follow = () => move(false);
    if (!point) watchers.add(follow);

    // the content may change size after it appears: move to fit, smoothly
    const resizer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(() => move(false));
    resizer?.observe(el);

    return () => {
      watchers.delete(follow);
      resizer?.disconnect();
    };
  }, [point, x, y]);

  return (
    <motion.div
      ref={ref}
      style={{ x, y }}
      data-side-x="left"
      data-side-y="above"
      className={cn("pointer-events-none fixed left-0 top-0", className)}
    >
      {children}
    </motion.div>
  );
}

interface FloatArrowProps {
  /** the bubble's fill, as svg fill classes (`fill-bg-elevated …`) */
  fillClassName: string;
  /** the bubble's border, as svg stroke classes; none for a bubble without one */
  strokeClassName?: string;
}

const ARROW_PLACEMENT_CLASS = cn(
  "pointer-events-none absolute",
  // its middle 14px in from the corner by the pointer (ARROW_INSET)
  "[[data-side-x=left]_&]:right-[8px] [[data-side-x=right]_&]:left-[8px]",
  // drawn pointing up: below the bubble it is turned to point down
  "[[data-side-y=above]_&]:top-full [[data-side-y=above]_&]:rotate-180 [[data-side-y=below]_&]:bottom-full",
);

/**
 * The triangle of a tooltip inside a CursorFloat, at the corner by the pointer and pointing at it:
 * down while the tooltip is above, up when it flipped below. Put it inside the bubble (relative).
 * Drawn entirely outside the bubble (as the wave hint on the home page does), so nothing of it
 * shows through a translucent bubble; its outline is only the two slanted sides.
 */
export function FloatArrow({
  fillClassName,
  strokeClassName,
}: FloatArrowProps) {
  return (
    <svg
      aria-hidden
      width="12"
      height="6"
      viewBox="0 0 12 6"
      className={ARROW_PLACEMENT_CLASS}
    >
      <path
        d="M0 6L5.1 0.9C5.6 0.4 6.4 0.4 6.9 0.9L12 6Z"
        className={fillClassName}
      />
      {strokeClassName ? (
        <path
          d="M0.7 6L5.2 1.5C5.65 1.05 6.35 1.05 6.8 1.5L11.3 6"
          fill="none"
          strokeWidth="1"
          className={strokeClassName}
        />
      ) : null}
    </svg>
  );
}
