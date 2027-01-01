import { useEffect, type RefObject } from "react";

/**
 * Keeps a page skeleton mounted until its content layer is actually visible.
 * When a preview is swapped in place the content layer starts transparent and
 * fades in, so the skeleton is dropped only once that layer's opacity reaches
 * 1; otherwise it is dropped on the first check. Checks run after a short
 * delay and then poll every 120ms until the fade completes.
 */
export function useSkeletonExit(
  isReady: boolean,
  skeletonExited: boolean,
  swapsInPlace: boolean,
  layerRef: RefObject<HTMLElement | null>,
  setSkeletonExited: (exited: boolean) => void,
) {
  useEffect(() => {
    if (!isReady || skeletonExited) return;
    let timer: ReturnType<typeof setTimeout>;
    const settle = () => {
      const layer = layerRef.current;
      const shown =
        !swapsInPlace ||
        !layer ||
        Number(getComputedStyle(layer).opacity) >= 0.99;
      if (shown) setSkeletonExited(true);
      else timer = setTimeout(settle, 120);
    };
    timer = setTimeout(settle, 250);
    return () => clearTimeout(timer);
  }, [isReady, skeletonExited, swapsInPlace, layerRef, setSkeletonExited]);
}
