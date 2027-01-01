import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { debouncedStorage } from "@/shared/utils/storage";

const STORAGE_KEY = "air_motion_prefs_v1";
const DEFAULT_POPUP_MORPH = true;

interface MotionPrefsState {
  /** search and the eq / speed popups grow out of the button that opened them */
  popupMorph: boolean;
  setPopupMorph: (enabled: boolean) => void;
}

interface StoredMotionPrefs {
  popupMorph?: unknown;
}

/** accepts a persisted blur only when it is a real boolean, otherwise falls back to the default */
function restoredPopupMorph(persisted: unknown): boolean {
  const saved = (persisted ?? {}) as StoredMotionPrefs;
  return typeof saved.popupMorph === "boolean"
    ? saved.popupMorph
    : DEFAULT_POPUP_MORPH;
}

export const useMotionPrefsStore = create<MotionPrefsState>()(
  persist(
    (set) => ({
      popupMorph: DEFAULT_POPUP_MORPH,
      setPopupMorph: (enabled) => set({ popupMorph: enabled }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => debouncedStorage),
      partialize: (state) => ({ popupMorph: state.popupMorph }),
      merge: (persisted, current) => ({
        ...current,
        popupMorph: restoredPopupMorph(persisted),
      }),
    },
  ),
);
