import { useEffect } from "react";
import {
  LEGACY_ACCENT,
  accentTones,
  useAccentStore,
} from "../store/accentStore";
import { useIsDarkTheme } from "../store/customizationStore";

const FILL_VAR = "--accent-brand";
const TEXT_VAR = "--accent-brand-text";
const INK_VAR = "--btn-primary-text";
const ACCENT_VARS = [FILL_VAR, TEXT_VAR, INK_VAR] as const;

/** mirrors the active accent (fill, text, ink tones) onto the root element as CSS variables */
export function useAccentSync(): void {
  const accent = useAccentStore((state) => state.accent);
  const dark = useIsDarkTheme();

  useEffect(() => {
    const { style } = document.documentElement;
    if (accent === LEGACY_ACCENT) {
      for (const name of ACCENT_VARS) style.removeProperty(name);
      return;
    }
    const tones = accentTones(accent, dark);
    style.setProperty(FILL_VAR, tones.fill);
    style.setProperty(TEXT_VAR, tones.text);
    style.setProperty(INK_VAR, tones.ink);
  }, [accent, dark]);
}
