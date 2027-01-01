import { useEffect as useEff } from "react";

/**
 * While a drag is active, invokes the follow callback once per animation frame so the lifted
 * card tracks the pointer even without a React re-render (scrolling, layout shifts elsewhere).
 */
export function useFollowWhileDragging(active: boolean, onFrame: () => void) {
  useEff(() => {
    if (!active) return;
    let running = true;
    let handle = 0;
    const tick = () => {
      if (!running) return;
      onFrame();
      handle = requestAnimationFrame(tick);
    };
    handle = requestAnimationFrame(tick);
    return () => {
      running = false;
      cancelAnimationFrame(handle);
    };
  }, [active, onFrame]);
}
