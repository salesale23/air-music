import { type ReactNode } from "react";
import { create } from "zustand";

export type WindowAnimationPhase = "idle" | "closing";

interface WindowAnimationStore {
  phase: WindowAnimationPhase;
  triggerMinimize: () => void;
  triggerClose: () => void;
  reset: () => void;
}

// The close button animates the whole app out (phase "closing") and only then
// asks the main process to close. With "minimize to tray" that close is
// intercepted and the window is hidden instead of destroyed, so without a way
// back the content stays at opacity 0 forever: on restore the window frame
// reappears (taskbar button, overlay dismissed by the show handler) but the
// app itself is invisible. The main process broadcasts the real visibility on
// every hide/show/minimize/restore, so reset the animation whenever the
// window comes back — this covers overlay click, tray, hotkey and relaunch.
let visibilityResetBound = false;
function bindVisibilityReset() {
  if (visibilityResetBound || typeof window === "undefined") return;
  visibilityResetBound = true;
  window.airElectron?.onWindowStateChange?.((state) => {
    if (state.isVisible !== false) {
      useWindowAnimationStore.getState().reset();
    }
  });
}

export const useWindowAnimationStore = create<WindowAnimationStore>(
  (set, get) => ({
    phase: "idle",
    reset: () => {
      if (get().phase !== "closing") return;
      set({ phase: "idle" });
    },
    triggerMinimize: () => {
      // Native instant minimize: zero DOM opacity/scale manipulation.
      // Preserves the DWM taskbar preview thumbnail perfectly and restores with zero grey flash or lag.
      void window.airElectron?.minimize?.();
    },
    triggerClose: () => {
      if (get().phase !== "idle") return;

      if (process.env.NODE_ENV === "test") {
        void window.airElectron?.close?.();
        return;
      }

      set({ phase: "closing" });
      setTimeout(() => {
        void window.airElectron?.close?.();
      }, 120);
    },
  }),
);

export function WindowAnimationContainer({
  children,
}: {
  children: ReactNode;
}) {
  bindVisibilityReset();
  const phase = useWindowAnimationStore((s) => s.phase);

  const closing = phase === "closing";
  // always transition so coming back from a tray hide animates in instead of
  // snapping (same values when idle, so first paint is unaffected)
  const motionStyle = {
    transform: closing ? "scale(0.94) translateY(8px)" : "none",
    opacity: closing ? 0 : 1,
    transformOrigin: "50% 50%",
    transition:
      "transform 120ms cubic-bezier(0.16, 1, 0.3, 1), opacity 110ms cubic-bezier(0.16, 1, 0.3, 1)",
  };

  return (
    <div className="h-full w-full transform-gpu" style={motionStyle}>
      {children}
    </div>
  );
}

export default WindowAnimationContainer;
