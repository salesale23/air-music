import { useEffect } from "react";
import { create } from "zustand";

export interface PageBackdropOptions {
  /** blur radius in px (default 32) */
  blur?: number;
  /** extra darkening on top of the cover, 0..1 (default 0) */
  dim?: number;
}

interface PageBackdropState {
  coverUrl?: string;
  options?: PageBackdropOptions;
  setCoverUrl: (coverUrl?: string, options?: PageBackdropOptions) => void;
}

export const usePageBackdropStore = create<PageBackdropState>((set) => ({
  coverUrl: undefined,
  options: undefined,
  setCoverUrl: (coverUrl, options) => set({ coverUrl, options }),
}));

/** Installs this page's cover backdrop for as long as the component is mounted. */
export function usePageBackdrop(coverUrl?: string, options?: PageBackdropOptions): void {
  const blur = options?.blur;
  const dim = options?.dim;
  useEffect(() => {
    const hasOptions = blur !== undefined || dim !== undefined;
    usePageBackdropStore.getState().setCoverUrl(coverUrl, hasOptions ? { blur, dim } : undefined);
    return () => usePageBackdropStore.getState().setCoverUrl(undefined);
  }, [coverUrl, blur, dim]);
}