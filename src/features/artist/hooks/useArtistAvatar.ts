import { useEffect, useState } from "react";
import { cachedArtistAvatar, loadArtistAvatar } from "../lib/artistAvatar";

interface LoadedAvatar {
  artistId: string;
  url: string | null;
}

/**
 * The picture of an artist: undefined while the lookup is still out (or may still start), null
 * when the artist has none, the url once known. Answers already in memory come back at once.
 */
export function useArtistAvatar(artistId?: string): string | null | undefined {
  const [resolved, setResolved] = useState<LoadedAvatar | null>(null);

  useEffect(() => {
    if (!artistId) return;
    if (cachedArtistAvatar(artistId) !== undefined) return;
    let alive = true;
    void loadArtistAvatar(artistId).then((url) => {
      if (alive) setResolved({ artistId, url });
    });
    return () => {
      alive = false;
    };
  }, [artistId]);

  if (!artistId) return null;
  if (resolved !== null && resolved.artistId === artistId) return resolved.url;
  return cachedArtistAvatar(artistId);
}
