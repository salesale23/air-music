import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { MotionGlobalConfig } from "framer-motion";

export const LOW_QUALITY_STORAGE_KEY = "air_low_quality_v1";
export const DEFAULT_LOW_QUALITY = false;

const FLAG_ON = "true";
const STORAGE_EVENT = "storage";

// The Animations setting also feeds MotionGlobalConfig.skipAnimations, so the
// animations store takes over the combined flag once it has loaded.
let motionSync: ((lowQuality: boolean) => void) | null = null;

/** Lets the animations store own the combined MotionGlobalConfig flag. */
export function registerLowQualityMotionSync(
  sync: ((lowQuality: boolean) => void) | null,
): void {
  motionSync = sync;
}

function syncMotion(enabled: boolean): void {
  if (motionSync) {
    motionSync(enabled);
  } else {
    MotionGlobalConfig.skipAnimations = enabled;
  }
}

interface LowQualityState {
  /** true when animations, blur, transparency and decorative effects are off */
  lowQuality: boolean;
  setLowQuality: (enabled: boolean) => void;
}

function setDocumentFlag(enabled: boolean): void {
  const root = document.documentElement;
  if (enabled) {
    root.dataset.lowQuality = FLAG_ON;
  } else {
    delete root.dataset.lowQuality;
  }
}

/**
 * Applies the choice to the document and to Framer Motion. The CSS in
 * globals.css keys off the `data-low-quality` attribute on <html>; setting
 * MotionGlobalConfig makes animations started from here on finish immediately.
 * Loops that already run are stopped by the components that own them.
 */
export function applyLowQualityPreference(enabled: boolean): void {
  syncMotion(enabled);
  if (typeof document === "undefined") return;
  setDocumentFlag(enabled);
}

function mergePersisted(
  persisted: unknown,
  current: LowQualityState,
): LowQualityState {
  const saved = (persisted ?? {}) as { lowQuality?: unknown };
  const lowQuality =
    typeof saved.lowQuality === "boolean"
      ? saved.lowQuality
      : DEFAULT_LOW_QUALITY;
  return { ...current, lowQuality };
}

export const useLowQualityStore = create<LowQualityState>()(
  persist(
    (set) => ({
      lowQuality: DEFAULT_LOW_QUALITY,
      setLowQuality: (enabled) => {
        const next = enabled === true;
        set({ lowQuality: next });
        applyLowQualityPreference(next);
      },
    }),
    {
      name: LOW_QUALITY_STORAGE_KEY,
      // Saved straight away rather than debounced: this tiny boolean must reach
      // the overlay window at once through the storage event.
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ lowQuality: state.lowQuality }),
      merge: mergePersisted,
      onRehydrateStorage: () => (state) => {
        applyLowQualityPreference(state?.lowQuality === true);
      },
    },
  ),
);

/** Reads the current value outside React, for plain helpers (scroll, drag). */
export function isLowQualityMode(): boolean {
  return useLowQualityStore.getState().lowQuality;
}

/** Subscribes a component to the setting. */
export function useLowQualityMode(): boolean {
  return useLowQualityStore((state) => state.lowQuality);
}

function initLowQualitySync(): void {
  if (typeof window !== "undefined") {
    // Settings changed in the other window (main <-> overlay) arrive as storage
    // events; rehydrating keeps both windows on the same value.
    window.addEventListener(STORAGE_EVENT, (event) => {
      if (event.key !== LOW_QUALITY_STORAGE_KEY && event.key !== null) return;
      void useLowQualityStore.persist.rehydrate();
    });
  }
  applyLowQualityPreference(useLowQualityStore.getState().lowQuality);
}

initLowQualitySync();
