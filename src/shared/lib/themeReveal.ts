import { flushSync } from "react-dom";
import { isLowQualityMode } from "./lowQuality";

const REVEAL_DURATION_MS = 520;
const REVEAL_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

export interface RevealOrigin {
  x: number;
  y: number;
}

function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function farthestCornerDistance(origin: RevealOrigin): number {
  return Math.hypot(
    Math.max(origin.x, window.innerWidth - origin.x),
    Math.max(origin.y, window.innerHeight - origin.y),
  );
}

export function revealThemeChange(apply: () => void, origin: RevealOrigin): void {
  if (
    typeof document.startViewTransition !== "function" ||
    prefersReducedMotion() ||
    isLowQualityMode()
  ) {
    return apply();
  }
  const transition = document.startViewTransition(() => {
    flushSync(apply);
  });
  void transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${origin.x}px ${origin.y}px)`,
            `circle(${farthestCornerDistance(origin)}px at ${origin.x}px ${origin.y}px)`,
          ],
        },
        { duration: REVEAL_DURATION_MS, easing: REVEAL_EASING, pseudoElement: "::view-transition-new(root)" },
      );
    })
    .catch(() => undefined);
}