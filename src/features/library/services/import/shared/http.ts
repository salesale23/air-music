// Event name used to cancel an in-flight delay.
const ABORT_EVENT = "abort";

export function requireOk(response: Response, provider: string): void {
  if (response.ok) return;
  throw new Error(`${provider} request failed (${response.status}).`);
}

export function delay(
  milliseconds: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener(ABORT_EVENT, onAbort);
      resolve();
    }, milliseconds);
    signal?.addEventListener(ABORT_EVENT, onAbort, { once: true });
  });
}
