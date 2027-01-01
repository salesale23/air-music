import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { debouncedStorage } from "@/shared/utils/storage";

interface RomanizationState {
  romanizedLyricsEnabled: boolean;
  setRomanizedLyricsEnabled: (enabled: boolean) => void;
  toggleRomanizedLyrics: () => void;
}

interface RomanizationSnapshot {
  romanizedLyricsEnabled: boolean;
}

// Persisted settings key, schema version and shipped default for romanization.
const STORAGE_KEY = "air_romanization_settings_v1";
const STORAGE_VERSION = 2;
const DEFAULT_ENABLED = false;

function pickSnapshot(state: RomanizationState): RomanizationSnapshot {
  return { romanizedLyricsEnabled: state.romanizedLyricsEnabled };
}

// Romanized lyrics are marked buggy, so the store ships them disabled. The
// warning dialog guards enabling them in the UI (RomanizationWarningDialog)
// while this store stays the plain source of truth so the overlay reads the
// same preference.
export const useRomanizationStore = create<RomanizationState>()(
  persist(
    (set, get) => ({
      romanizedLyricsEnabled: DEFAULT_ENABLED,
      setRomanizedLyricsEnabled: (enabled) => {
        set({ romanizedLyricsEnabled: enabled });
      },
      toggleRomanizedLyrics: () => {
        set({ romanizedLyricsEnabled: !get().romanizedLyricsEnabled });
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => debouncedStorage),
      partialize: pickSnapshot,
    },
  ),
);
