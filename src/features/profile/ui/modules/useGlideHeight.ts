import { useLayoutEffect, useRef } from "react";
import { GLIDE_HEIGHT_ID, glideHeight } from "./dragMotion";

/** how far back the speed probe samples a running height glide (about one frame) */
const PROBE_WINDOW_MS = 16;
/** sub-pixel differences are layout noise, not a resize worth animating */
const HEIGHT_EPSILON = 0.5;

interface HeightGlide {
  from: number;
  to: number;
  velocity: number;
}

/** px per ms the element's height is changing at right now, read from one probe window earlier */
function measureVelocity(
  el: HTMLElement,
  animation: Animation,
  height: number,
): number {
  const at = animation.currentTime;
  if (typeof at !== "number" || at < PROBE_WINDOW_MS) return 0;
  animation.currentTime = at - PROBE_WINDOW_MS;
  const earlier = el.getBoundingClientRect().height;
  animation.currentTime = at;
  return (height - earlier) / PROBE_WINDOW_MS;
}

/** moves the new animation's clock back so it starts where the cancelled one stopped */
function resumeAt(animation: Animation, offset: number): void {
  const timelineNow = document.timeline.currentTime;
  if (typeof timelineNow === "number")
    animation.startTime = timelineNow - offset;
}

/**
 * A ref for an element whose height should glide on a spring-ish curve whenever its content
 * resizes. Runs after every render: measures the natural height, cancels any glide still
 * running (keeping where it was and how fast it moved) and animates from there to the new one.
 */
export function useGlideHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const lastNatural = useRef<number | null>(null);
  const glideInFlight = useRef<HeightGlide | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const running = el
      .getAnimations()
      .find((animation) => animation.id === GLIDE_HEIGHT_ID);
    const shown = el.getBoundingClientRect().height;
    const elapsed = running?.currentTime ?? null;
    const velocity = running ? measureVelocity(el, running, shown) : 0;
    running?.cancel();

    const natural = el.offsetHeight;
    const interrupted = running ? glideInFlight.current : null;
    if (interrupted && Math.abs(interrupted.to - natural) <= HEIGHT_EPSILON) {
      // the target did not really move: pick the old glide up instead of restarting it
      const resumed = glideHeight(
        el,
        interrupted.from,
        interrupted.to,
        interrupted.velocity,
      );
      resumeAt(resumed, typeof elapsed === "number" ? elapsed : 0);
      return;
    }

    const start = running ? shown : lastNatural.current;
    lastNatural.current = natural;
    if (start === null || Math.abs(start - natural) <= HEIGHT_EPSILON) return;

    glideInFlight.current = { from: start, to: natural, velocity };
    const next = glideHeight(el, start, natural, velocity);
    if (running) resumeAt(next, 0);
  });

  return ref;
}
