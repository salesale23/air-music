import { useEffect } from "react";

const PRESENCE_THROTTLE_MS = 2_000;

/** report user activity to the main process, at most once every two seconds */
export function useWindowPresence(): void {
  useEffect(() => {
    const notePresence = window.airElectron?.notePresence;
    if (!notePresence) return;

    let lastSentAt = 0;
    const handlePointerMove = () => {
      const now = Date.now();
      if (now - lastSentAt < PRESENCE_THROTTLE_MS) return;
      lastSentAt = now;
      notePresence();
    };

    document.addEventListener("pointermove", handlePointerMove, {
      passive: true,
    });
    return () => {
      document.removeEventListener("pointermove", handlePointerMove);
    };
  }, []);
}
