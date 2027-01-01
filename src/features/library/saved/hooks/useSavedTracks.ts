import { useEffect } from "react";
import { useSavedTracksStore } from "../store/savedTracksStore";

// Load state tokens reported by the saved tracks store.
const SAVED_IDLE = "idle";
const SAVED_LOADING = "loading";
const SAVED_UNAVAILABLE = "unavailable";

export function useSavedTracks() {
  const tracks = useSavedTracksStore((selector) => selector.tracks);
  const loadState = useSavedTracksStore((selector) => selector.loadState);
  const load = useSavedTracksStore((selector) => selector.load);

  useEffect(() => {
    if (loadState === SAVED_IDLE) {
      void load();
    }
  }, [loadState, load]);

  const isLoading = loadState === SAVED_IDLE || loadState === SAVED_LOADING;
  const isAvailable = loadState !== SAVED_UNAVAILABLE;
  return { tracks, isLoading, isAvailable };
}
