import { isLowQualityMode } from "@/shared/lib/lowQuality";

/** pointer travel in px before a press on a card becomes a drag */
export const DRAG_THRESHOLD = 5;
/** how long a card must stay over a target before the layout follows it */
export const HOVER_DELAY_MS = 120;
/** the lifted card is drawn a touch larger so it reads as picked up */
export const LIFT_SCALE = 1.02;

const REST_MS = 220;
const ALIGN_DURATION_MS = 460;
const STAGGER_STEP_MS = 50;
/** the profile's house curve: quick off the mark, soft landing */
const MOTION_CURVE = "cubic-bezier(0.22, 1, 0.36, 1)";
const GLIDE_FLOOR_MS = 280;
const GLIDE_CEILING_MS = 460;
const GLIDE_PACE_MS = 1.6;
/** the share of the gesture spent steering the curve towards the release speed */
const HANDOFF_SHARE = 0.3;
const MAX_ENTRY_SLOPE = 3;
const ALIGN_CURVE = MOTION_CURVE;
const HEIGHT_CURVE = MOTION_CURVE;

export const GLIDE_HEIGHT_ID = "glide-height";

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** the element's border box in its offset parent's coordinates */
export function boxOf(el: HTMLElement): Box {
  const originX = el.offsetLeft;
  const originY = el.offsetTop;
  return {
    left: originX,
    top: originY,
    right: originX + el.offsetWidth,
    bottom: originY + el.offsetHeight,
  };
}

export function inside(box: Box, x: number, y: number): boolean {
  const withinX = x >= box.left && x <= box.right;
  const withinY = y >= box.top && y <= box.bottom;
  return withinX && withinY;
}

function motionIsReduced(): boolean {
  return (
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    isLowQualityMode()
  );
}

/** 0 when motion is turned down (the setting or low quality mode), the asked duration otherwise */
function settleDuration(duration = REST_MS): number {
  return motionIsReduced() ? 0 : duration;
}

/** slides the element from the given transform back to rest; settles when it is done or cut short */
export async function glideFrom(
  el: HTMLElement,
  transform: string,
): Promise<void> {
  try {
    const frames = [{ transform }, { transform: "none" }];
    await el.animate(frames, {
      duration: settleDuration(),
      easing: MOTION_CURVE,
    }).finished;
  } catch {
    // a newer animation took over: there is nothing left to await
  }
}

interface Shift {
  dx: number;
  dy: number;
  top: number;
}

/** how far the element sits from the box it occupied before the layout change */
function shiftFrom(el: HTMLElement, previous: Box): Shift {
  const current = boxOf(el);
  return {
    dx: previous.left - current.left,
    dy: previous.top - current.top,
    top: current.top,
  };
}

function slideFrom(el: HTMLElement, shift: { dx: number; dy: number }): void {
  if (shift.dx === 0 && shift.dy === 0) return;
  void glideFrom(el, `translate(${shift.dx}px, ${shift.dy}px)`);
}

/** slides every card from where it was before the layout change to where it is now */
export function glideMoved(
  cards: Map<string, HTMLElement>,
  previous: Map<string, Box>,
  skip: string | undefined,
): void {
  for (const [key, el] of cards) {
    if (key === skip) continue;
    const before = previous.get(key);
    if (!before) continue;
    slideFrom(el, shiftFrom(el, before));
  }
}

/** the same slide, staggered top to bottom with a long soft landing, after a programmatic relayout */
export function glideAligned(
  cards: Map<string, HTMLElement>,
  previous: Map<string, Box>,
): void {
  const moved: { el: HTMLElement; shift: Shift }[] = [];
  for (const [key, el] of cards) {
    const before = previous.get(key);
    if (!before) continue;
    const shift = shiftFrom(el, before);
    if (shift.dx === 0 && shift.dy === 0) continue;
    moved.push({ el, shift });
  }
  moved.sort((first, second) => first.shift.top - second.shift.top);
  moved.forEach(({ el, shift }, order) => {
    const delay = settleDuration(order * STAGGER_STEP_MS);
    el.animate(
      [
        { transform: `translate(${shift.dx}px, ${shift.dy}px)` },
        { transform: "none" },
      ],
      {
        duration: settleDuration(ALIGN_DURATION_MS),
        delay,
        easing: ALIGN_CURVE,
        fill: "backwards",
      },
    );
  });
}

/** longer moves take longer, within limits */
function heightDuration(distance: number): number {
  const wanted = Math.abs(distance) * GLIDE_PACE_MS;
  return Math.min(GLIDE_CEILING_MS, Math.max(GLIDE_FLOOR_MS, wanted));
}

/** a curve whose initial slope follows the speed the height already had, so a turn is seamless */
function heightEasing(distance: number, velocity: number): string {
  if (distance === 0) return HEIGHT_CURVE;
  const slope = (velocity * heightDuration(distance)) / distance;
  if (slope <= 0) return HEIGHT_CURVE;
  const handoff = Math.min(slope, MAX_ENTRY_SLOPE) * HANDOFF_SHARE;
  return `cubic-bezier(${HANDOFF_SHARE}, ${handoff}, 0.35, 1)`;
}

export function glideHeight(
  el: HTMLElement,
  from: number,
  to: number,
  velocity = 0,
): Animation {
  const distance = to - from;
  const keyframes = [{ height: `${from}px` }, { height: `${to}px` }];
  return el.animate(keyframes, {
    id: GLIDE_HEIGHT_ID,
    duration: settleDuration(heightDuration(distance)),
    easing: heightEasing(distance, velocity),
  });
}

/** eats the click the browser fires right after a drag release */
export function swallowNextClick(): void {
  const swallow = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, true), 0);
}

/** moves the lifted card under the pointer, scaled up, without layout */
export function liftTo(el: HTMLElement, left: number, top: number): void {
  const offsetX = left - el.offsetLeft;
  const offsetY = top - el.offsetTop;
  el.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${LIFT_SCALE})`;
}

/** puts the card back in the flow and slides it from its last lifted spot into place */
export function landFrom(
  el: HTMLElement,
  left: number,
  top: number,
): Promise<void> {
  el.style.transform = "";
  const offsetX = left - el.offsetLeft;
  const offsetY = top - el.offsetTop;
  return glideFrom(
    el,
    `translate(${offsetX}px, ${offsetY}px) scale(${LIFT_SCALE})`,
  );
}
