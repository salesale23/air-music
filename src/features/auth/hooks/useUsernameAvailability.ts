import { useEffect, useState } from "react";

export type UsernameStatus = "idle" | "checking" | "available" | "taken";

const USERNAME_RE = /^[a-z0-9_]{3,30}$/;
const STATUS_IDLE = "idle";
const STATUS_CHECKING = "checking";
const STATUS_AVAILABLE = "available";
const STATUS_TAKEN = "taken";
const DEBOUNCE_MS = 400;

/**
 * Resolves a username against the Supabase profiles table, matching without
 * case via the username_lower unique index. Malformed names remain idle so
 * callers can display their own format hint; request failures also settle on
 * idle, leaving the final decision to the server-side claim.
 */
export function useUsernameAvailability(
  username: string,
  enabled: boolean,
): UsernameStatus {
  const [status, setStatus] = useState<UsernameStatus>(STATUS_IDLE);
  const clean = username.trim().toLowerCase();
  const valid = USERNAME_RE.test(clean);

  useEffect(() => {
    if (!enabled || !valid) {
      setStatus(STATUS_IDLE);
      return;
    }
    let cancelled = false;
    setStatus(STATUS_CHECKING);
    const timer = window.setTimeout(() => {
      const bridge = window.airElectron?.supabaseAuth;
      if (!bridge?.checkUsername) {
        if (!cancelled) setStatus(STATUS_IDLE);
        return;
      }
      void bridge
        .checkUsername(clean)
        .then((reply) => {
          if (cancelled) return;
          if (reply.taken) setStatus(STATUS_TAKEN);
          else if (reply.ok) setStatus(STATUS_AVAILABLE);
          else setStatus(STATUS_IDLE);
        })
        .catch(() => {
          if (!cancelled) setStatus(STATUS_IDLE);
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [clean, enabled, valid]);

  return status;
}
