import { useTheme } from "next-themes";
import { usePageBackdropStore } from "@/shared/lib";
import { useLowQualityMode } from "@/shared/lib/lowQuality";

const DARK = "dark";
const LIGHT = "light";
const THEME_ATTR = "data-theme";
const THEME_STORAGE_KEY = "theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function themeIsDark(value: string | null): boolean | null {
  if (value === DARK) return true;
  if (value === LIGHT) return false;
  return null;
}

/** reads the theme attribute first, then the saved preference, then the OS colour scheme */
function getIsDarkTheme(): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  const attr = themeIsDark(root.getAttribute(THEME_ATTR));
  if (attr !== null) return attr;
  try {
    const saved = themeIsDark(localStorage.getItem(THEME_STORAGE_KEY));
    if (saved !== null) return saved;
  } catch {
    // storage may be unavailable; fall through to the media query
  }
  return window.matchMedia?.(DARK_QUERY)?.matches ?? false;
}

export function useIsDarkTheme(): boolean {
  const { resolvedTheme } = useTheme();
  return resolvedTheme ? resolvedTheme === DARK : getIsDarkTheme();
}

export function useEffectiveCoverGlow(): boolean {
  const dark = useIsDarkTheme();
  const lowQuality = useLowQualityMode();
  return dark && !lowQuality;
}

export function useHasPageBackdrop(): boolean {
  const coverGlow = useEffectiveCoverGlow();
  const hasCover = usePageBackdropStore((state) => Boolean(state.coverUrl));
  return coverGlow && hasCover;
}
