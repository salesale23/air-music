import { useTheme } from "next-themes";
import likesCover from "@/assets/likes-cover.svg";
import cachedSongsCover from "@/assets/cached-songs-cover.svg";
import localFilesCover from "@/assets/local-files-cover.svg";
import {
  buildLightCachedCoverSvg,
  buildLightLikesCoverSvg,
  buildLightLocalFilesCoverSvg,
  svgToDataUrl,
} from "../lib/likesCoverPalette";

let lightLikesCover: string | null = null;
let lightCachedCover: string | null = null;
let lightLocalCover: string | null = null;

function cachedLightCover(
  current: string | null,
  build: () => string,
): string {
  return current ?? svgToDataUrl(build());
}

function getLightLikesCover(): string {
  lightLikesCover = cachedLightCover(lightLikesCover, buildLightLikesCoverSvg);
  return lightLikesCover;
}

function getLightCachedCover(): string {
  lightCachedCover = cachedLightCover(lightCachedCover, buildLightCachedCoverSvg);
  return lightCachedCover;
}

function getLightLocalCover(): string {
  lightLocalCover = cachedLightCover(lightLocalCover, buildLightLocalFilesCoverSvg);
  return lightLocalCover;
}

function useCover(light: string, dark: string): string {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === "light" ? light : dark;
}

export function useLikesCover(): string {
  return useCover(getLightLikesCover(), likesCover);
}

export function useCachedCover(): string {
  return useCover(getLightCachedCover(), cachedSongsCover);
}

export function useLocalFilesCover(): string {
  return useCover(getLightLocalCover(), localFilesCover);
}
