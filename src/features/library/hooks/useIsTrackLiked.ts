import { useMemo } from "react";
import { useLikedTracks } from "./useLikedTracks";

export function useIsTrackLiked(trackId: string | undefined): boolean {
  const { data } = useLikedTracks();
  return useMemo(() => {
    const tracks = data?.tracks;
    if (!trackId || !tracks) return false;
    return tracks.some((track) => track.id === trackId);
  }, [trackId, data]);
}
