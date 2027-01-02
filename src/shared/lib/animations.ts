import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { MotionGlobalConfig } from "framer-motion";
import {
  isLowQualityMode,
  registerLowQualityMotionSync,
  useLowQualityStore,
} from "./lowQuality";

export const ANIMATIONS_STORAGE_KEY = "air_animations_v1";
export const DEFAULT_ANIMATIONS = true;

const STORAGE_EVENT = "storage";

interface AnimationsState {
  /** true when Air plays its own motion and transitions */
  animations: boolean;
  setAnimations: (enabled: boolean) => void;
}

/**
 * Applies the choice to the document and to Framer Motion. The CSS in
 * globals.css keys off the `data-animations` attribute on <html>, which wins
 * over the Windows "show animations" setting. Low quality mode always switches
 * animations off without touching the saved choice.
 */
export function applyAnimationsPreference(enabled: boolean): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.animations = enabled ? "true" : "false";
  }
  syncMotionSkip(enabled);
}

function syncMotionSkip(
  animations: boolean,
  lowQuality = isLowQualityMode(),
): void {
  MotionGlobalConfig.skipAnimations = !animations || lowQuality;
}

function mergePersisted(
  persisted: unknown,
  current: AnimationsState,
): AnimationsState {
  const saved = (persisted ?? {}) as { animations?: unknown };
  const animations =
    typeof saved.animations === "boolean"
      ? saved.animations
      : DEFAULT_ANIMATIONS;
  return { ...current, animations };
}

export const useAnimationsStore = create<AnimationsState>()(
  persist(
    (set) => ({
      animations: DEFAULT_ANIMATIONS,
      setAnimations: (enabled) => {
        const next = enabled === true;
        set({ animations: next });
        applyAnimationsPreference(next);
      },
    }),
    {
      name: ANIMATIONS_STORAGE_KEY,
      // Saved straight away rather than debounced: this tiny boolean must reach
      // the overlay window at once through the storage event.
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ animations: state.animations }),
      merge: mergePersisted,
      onRehydrateStorage: () => (state) => {
        const value =
          typeof state?.animations === "boolean"
            ? state.animations
            : DEFAULT_ANIMATIONS;
        applyAnimationsPreference(value);
      },
    },
  ),
);

/** Reads the effective value outside React, for plain helpers (scroll, drag). */
export function areAnimationsEnabled(): boolean {
  return useAnimationsStore.getState().animations && !isLowQualityMode();
}

/** Subscribes a component to the effective value (off while low quality is on). */
export function useAnimationsEnabled(): boolean {
  const animations = useAnimationsStore((state) => state.animations);
  const lowQuality = useLowQualityStore((state) => state.lowQuality);
  return animations && !lowQuality;
}

// Low quality mode also switches animations off. It asks the animations store
// for the combined flag so the two stores never fight over Framer Motion.
registerLowQualityMotionSync((lowQuality) => {
  syncMotionSkip(useAnimationsStore.getState().animations, lowQuality);
});

function initAnimationsSync(): void {
  if (typeof window !== "undefined") {
    // Settings changed in the other window (main <-> overlay) arrive as storage
    // events; rehydrating keeps both windows on the same value.
    window.addEventListener(STORAGE_EVENT, (event) => {
      if (event.key !== ANIMATIONS_STORAGE_KEY && event.key !== null) return;
      void useAnimationsStore.persist.rehydrate();
    });
  }
  applyAnimationsPreference(useAnimationsStore.getState().animations);
}

initAnimationsSync();
