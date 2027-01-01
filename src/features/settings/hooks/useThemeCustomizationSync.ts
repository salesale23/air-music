import { useEffect } from "react";
import { useEffectiveCoverGlow } from "../store/customizationStore";
import { useAccentSync } from "./useAccentSync";

const COVER_GLOW_ATTR = "coverGlow";

/** keeps the root cover-glow flag and accent CSS variables in step with the stores */
export function useThemeCustomizationSync(): void {
  const coverGlow = useEffectiveCoverGlow();
  useAccentSync();

  useEffect(() => {
    const root = document.documentElement;
    root.dataset[COVER_GLOW_ATTR] = coverGlow ? "on" : "off";
  }, [coverGlow]);
}
