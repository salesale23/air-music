import { useEffect } from "react";
import { useLocalLibraryStore } from "../store/localLibraryStore";

// Load state tokens reported by the local library store.
const LOCAL_IDLE = "idle";
const LOCAL_LOADING = "loading";
const LOCAL_UNAVAILABLE = "unavailable";

export function useLocalTracks() {
  const tracks = useLocalLibraryStore((s) => s.tracks);
  const loadState = useLocalLibraryStore((s) => s.loadState);
  const load = useLocalLibraryStore((s) => s.load);

  useEffect(() => {
    if (loadState !== LOCAL_IDLE) return;
    void load();
  }, [loadState, load]);

  const busy = loadState === LOCAL_IDLE || loadState === LOCAL_LOADING;
  return {
    tracks,
    isLoading: busy,
    isAvailable: loadState !== LOCAL_UNAVAILABLE,
  };
}
