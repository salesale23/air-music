/** Surfaces an abort signal's reason; a live signal is a no-op. */
export function rethrowIfAborted(signal?: AbortSignal | null): void {
  if (signal?.aborted) throw signal.reason;
}