import * as react from "react";
import { loadCoverElement as loadCover } from "@/features/covers/lib/coverArt";
import {
  extractBannerRgb as extractRgb,
  lightBannerRgb as paleRgb,
} from "@/shared/lib/color";

const { useEffect, useState } = react;

/** A header fill in both themes: a deep one for dark, a pale tint of the same hue for light. */
type BannerPair = {
  dark: string;
  light: string;
};

export type BannerColors = BannerPair;

const colorCache = new Map<string, BannerPair>();

const toCssRgb = (rgb: [number, number, number]): string =>
  `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;

/** The cover's prevailing hue as header fills, or null until it is read. */
export const useBannerColor = (url: string | undefined): BannerPair | null => {
  const [colors, setColors] = useState<BannerPair | null>(() =>
    url ? (colorCache.get(url) ?? null) : null,
  );

  useEffect(() => {
    if (!url) {
      setColors(null);
      return;
    }
    const known = colorCache.get(url);
    if (known) {
      setColors(known);
      return;
    }
    let alive = true;
    void loadCover(url).then((element) => {
      if (!alive || !element) return;
      const rgb = extractRgb(element);
      if (!rgb) return;
      const pair: BannerPair = {
        dark: toCssRgb(rgb),
        light: toCssRgb(paleRgb(rgb)),
      };
      colorCache.set(url, pair);
      setColors(pair);
    });
    return () => {
      alive = false;
    };
  }, [url]);

  return colors;
};

export { useBannerColor as default };
