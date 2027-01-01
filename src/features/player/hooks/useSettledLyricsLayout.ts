import { useState } from "react";

export interface SettledLyricsLayoutInput {
  isMatchingTrack: boolean;
  lyricsLoading: boolean;
  hasLyrics: boolean;
}

export function useSettledLyricsLayout({
  isMatchingTrack,
  lyricsLoading,
  hasLyrics,
}: SettledLyricsLayoutInput): boolean {
  const resolved = isMatchingTrack && !lyricsLoading;
  const compactWhenResolved = resolved && !hasLyrics;
  const [isCompact, setIsCompact] = useState(compactWhenResolved);

  if (resolved && isCompact !== compactWhenResolved) {
    setIsCompact(compactWhenResolved);
  }

  if (!resolved) return isCompact;
  return compactWhenResolved;
}
