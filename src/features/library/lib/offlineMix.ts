import type { Track } from "@/shared/types";

export function mergeOfflineTracks(...sources: Track[][]): Track[] {
  const seenIds = new Set<string>();
  const merged: Track[] = [];
  for (const source of sources) {
    for (const track of source) {
      if (seenIds.has(track.id)) continue;
      seenIds.add(track.id);
      merged.push(track);
    }
  }
  return merged;
}
