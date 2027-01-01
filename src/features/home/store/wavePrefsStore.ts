import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { WaveDiscovery } from "@/shared/api";
import { debouncedStorage } from "@/shared/utils/storage";

interface WavePrefsSnapshot {
  userId: string | null;
  styleId: string | null;
  discovery: WaveDiscovery;
}

interface WavePrefsState extends WavePrefsSnapshot {
  setPrefs: (
    userId: string | null,
    styleId: string | null,
    discovery: WaveDiscovery,
  ) => void;
}

// Persist key and the discovery flavour used before any preference is saved.
const STORAGE_KEY = "air_wave_prefs_v2";
const DEFAULT_DISCOVERY: WaveDiscovery = "balanced";

const EMPTY_PREFS: WavePrefsSnapshot = {
  userId: null,
  styleId: null,
  discovery: DEFAULT_DISCOVERY,
};

function partializePrefs(state: WavePrefsState): WavePrefsSnapshot {
  const { userId, styleId, discovery } = state;
  return { userId, styleId, discovery };
}

export const useWavePrefsStore = create<WavePrefsState>()(
  persist(
    (setState) => ({
      ...EMPTY_PREFS,
      setPrefs: (userId, styleId, discovery) => {
        setState({ userId, styleId, discovery });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => debouncedStorage),
      partialize: partializePrefs,
    },
  ),
);
