/**
 * Listener set for the module-level library stores (liked tracks, playlists):
 * `emit` wakes every subscriber, `subscribe` returns the unsubscribe callback
 * expected by useSyncExternalStore.
 */
export function createListenerSet() {
  const listeners = new Set<() => void>();
  return {
    emit(): void {
      listeners.forEach((l) => l());
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
