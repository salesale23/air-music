import { ApiError } from "../apiError";

export const DEFAULT_TIMEOUT_MS = 15000;

const TIMEOUT_MESSAGE =
  "Request timed out. Please check your network connection.";
const NETWORK_MESSAGE = "Network error. Unable to reach server.";

export async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = init?.signal;
  let didTimeout = false;

  const timer = setTimeout(() => {
    didTimeout = true;
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  let detachCallerAbort: (() => void) | null = null;
  if (callerSignal) {
    if (callerSignal.aborted) {
      clearTimeout(timer);
      controller.abort(callerSignal.reason);
    } else {
      const onCallerAbort = () => {
        clearTimeout(timer);
        controller.abort(callerSignal.reason);
      };
      callerSignal.addEventListener("abort", onCallerAbort);
      detachCallerAbort = () => {
        callerSignal.removeEventListener("abort", onCallerAbort);
      };
    }
  }

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (didTimeout) {
      throw new ApiError(0, TIMEOUT_MESSAGE, "TIMEOUT_ERROR");
    }
    if (callerSignal?.aborted) throw err;
    throw new ApiError(0, NETWORK_MESSAGE, "NETWORK_ERROR");
  } finally {
    clearTimeout(timer);
    detachCallerAbort?.();
  }
}
