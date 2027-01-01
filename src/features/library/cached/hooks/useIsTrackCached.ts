import { useCallback, useSyncExternalStore } from "react";
import { audioCache } from "@/shared/storage";

// Subscription adapter handed to the external store for cached id changes.
function subscribeToCachedIds(listener: () => void): () => void {
  return audioCache.subscribeCachedIds(listener);
}

// Server snapshot used during hydration: nothing is cached on the server.
function serverCachedSnapshot(): boolean {
  return false;
}

export function useIsTrackCached(trackId: string | undefined): boolean {
  const getSnapshot = useCallback((): boolean => {
    if (!trackId) return false;
    return audioCache.isCached(trackId);
  }, [trackId]);

  return useSyncExternalStore(
    subscribeToCachedIds,
    getSnapshot,
    serverCachedSnapshot,
  );
}
