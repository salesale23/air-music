import { useEffect, useState } from "react";
import { loadCoverElement } from "@/features/covers/lib/coverArt";
import { extractDarkDominantRgb, type DominantDarkColor } from "@/shared/lib/color";

export type { DominantDarkColor };

const colorCache = new Map<string, DominantDarkColor>();

function toDominantColor([r, g, b]: [number, number, number]): DominantDarkColor {
  return {
    r,
    g,
    b,
    rgb: `rgb(${r}, ${g}, ${b})`,
    rgba: (alpha: number) => `rgba(${r}, ${g}, ${b}, ${alpha})`,
  };
}

export function useDominantDarkColor(imageUrl: string | undefined): DominantDarkColor | null {
  const [color, setColor] = useState<DominantDarkColor | null>(() => (imageUrl ? (colorCache.get(imageUrl) ?? null) : null));

  useEffect(() => {
    if (!imageUrl) {
      setColor(null);
      return;
    }
    const cached = colorCache.get(imageUrl);
    if (cached) {
      setColor(cached);
      return;
    }
    let active = true;
    void loadCoverElement(imageUrl).then((element) => {
      if (!active || !element) return;
      const extracted = extractDarkDominantRgb(element);
      if (!extracted) return;
      const result = toDominantColor(extracted);
      colorCache.set(imageUrl, result);
      setColor(result);
    });
    return () => {
      active = false;
    };
  }, [imageUrl]);

  return color;
}

export default useDominantDarkColor;