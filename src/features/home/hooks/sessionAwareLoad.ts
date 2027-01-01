import { useSyncExternalStore } from "react";
import { getAuthSession, isLocalOnlyBaseUrl } from "@/shared/api";

const RETRY_DELAYS_MS = [1_000, 3_000, 8_000, 20_000];
const NO_RETRY: readonly number[] = [];
const AUTH_CHANGE_EVENT = "auth:changed";
const EMPTY_OWNER = "";
const RETRYABLE_STATUS = new Set([0, 401, 408, 429]);
const SERVER_ERROR_MIN = 500;

function subscribe(onChange: () => void): () => void {
  window.addEventListener(AUTH_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, onChange);
  };
}

function ownerSnapshot(): string {
  return getAuthSession()?.user?.id ?? EMPTY_OWNER;
}

export function useSessionOwner(): string {
  return useSyncExternalStore(subscribe, ownerSnapshot, ownerSnapshot);
}

function isRetryable(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  if (typeof status !== "number") return true;
  if (status >= SERVER_ERROR_MIN) return true;
  return RETRYABLE_STATUS.has(status);
}

export async function loadWithRetry<T>(
  load: () => Promise<T>,
  isActive: () => boolean,
  delays: readonly number[] = RETRY_DELAYS_MS,
): Promise<T> {
  // A local-only setup has no old backend to fall back to; retrying a dead
  // localhost:3000 would stall the home page for around 30s. Make one try and
  // let callers drop back to local data.
  const effectiveDelays = isLocalOnlyBaseUrl() ? NO_RETRY : delays;
  let attempt = 0;
  for (;;) {
    try {
      return await load();
    } catch (err) {
      const canRetry =
        attempt < effectiveDelays.length && isActive() && isRetryable(err);
      if (!canRetry) throw err;
      const waitMs = effectiveDelays[attempt];
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      if (!isActive()) throw err;
      attempt += 1;
    }
  }
}
