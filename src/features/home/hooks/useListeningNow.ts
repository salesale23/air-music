import { useMemo } from "react";
import type { Track } from "@/shared/types";
import { useHomeFeedResource } from "./useHomeFeed";

const LIMIT = 9;

export function useListeningNow() {
  const { data, isLoading } = useHomeFeedResource();
  const tracks = useMemo<Track[]>(() => {
    const sections = data?.sections ?? [];
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const s of sections) for (const t of s.tracks) {
      if (seen.has(t.id)) continue;
      seen.add(t.id); out.push(t);
      if (out.length >= LIMIT) return out;
    }
    return out;
  }, [data]);
  return { tracks, isLoading };
}
