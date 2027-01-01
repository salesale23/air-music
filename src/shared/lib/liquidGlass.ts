import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export const LIQUID_GLASS_STORAGE_KEY = "air_liquid_glass_v1";
export const DEFAULT_LIQUID_GLASS = false;

const FLAG_ON = "true";
const OVERLAY_HASH_PREFIX = "#/overlay";

interface LiquidGlassState {
  /** optional frosted-glass appearance for the main window */
  liquidGlass: boolean;
  setLiquidGlass: (enabled: boolean) => void;
}

function isOverlayWindow(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.hash.startsWith(OVERLAY_HASH_PREFIX);
}

function setDocumentFlag(enabled: boolean): void {
  const root = document.documentElement;
  if (enabled) {
    root.dataset.liquidGlass = FLAG_ON;
  } else {
    delete root.dataset.liquidGlass;
  }
}

/**
 * Applies the style choice to the main window's document. The CSS in
 * globals.css keys off the `data-liquid-glass` attribute on <html> and skips it
 * while low quality mode is on (the `data-low-quality` flag), so low quality
 * always wins without touching the saved choice. The desktop lyrics overlay is
 * left alone so its text stays readable on any wallpaper.
 */
export function applyLiquidGlassPreference(enabled: boolean): void {
  if (typeof document === "undefined" || isOverlayWindow()) return;
  setDocumentFlag(enabled);
}

function mergePersisted(
  persisted: unknown,
  current: LiquidGlassState,
): LiquidGlassState {
  const saved = (persisted ?? {}) as { liquidGlass?: unknown };
  const liquidGlass =
    typeof saved.liquidGlass === "boolean"
      ? saved.liquidGlass
      : DEFAULT_LIQUID_GLASS;
  return { ...current, liquidGlass };
}

export const useLiquidGlassStore = create<LiquidGlassState>()(
  persist(
    (set) => ({
      liquidGlass: DEFAULT_LIQUID_GLASS,
      setLiquidGlass: (enabled) => {
        const next = enabled === true;
        set({ liquidGlass: next });
        applyLiquidGlassPreference(next);
      },
    }),
    {
      name: LIQUID_GLASS_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ liquidGlass: state.liquidGlass }),
      merge: mergePersisted,
      onRehydrateStorage: () => (state) => {
        applyLiquidGlassPreference(state?.liquidGlass === true);
      },
    },
  ),
);

/** Subscribes a component to the setting. */
export function useLiquidGlass(): boolean {
  return useLiquidGlassStore((state) => state.liquidGlass);
}

function initLiquidGlass(): void {
  applyLiquidGlassPreference(useLiquidGlassStore.getState().liquidGlass);
}

initLiquidGlass();
