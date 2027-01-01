import { api, ApiError } from "@/shared/api";
import { getAuthErrorCode } from "../store/authStore";

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Fallback link lifetime, rate-limit status and error code for reset requests.
const DEFAULT_EXPIRES_IN_MINUTES = 30;
const RATE_LIMIT_STATUS = 429;
const RATE_LIMITED_CODE = "rate_limited";

export type ResetRequestOutcome =
  | { kind: "sent"; expiresInMinutes: number }
  | { kind: "invalid_email" }
  | { kind: "error"; code: string; error: unknown };

const requestLink = (email: string) => api.requestPasswordReset(email);

function failureOutcome(error: unknown): ResetRequestOutcome {
  if (error instanceof ApiError && error.status === RATE_LIMIT_STATUS) {
    return { kind: "error", code: RATE_LIMITED_CODE, error };
  }
  return { kind: "error", code: getAuthErrorCode(error), error };
}

/**
 * Asks for a reset link from the sign-in screen. A sent outcome only confirms
 * that the api accepted the request: the answer is identical whether or not
 * the email belongs to an account.
 */
export async function requestResetLink(
  rawEmail: string,
  send: (email: string) => Promise<{ expiresInMinutes: number }> = requestLink,
): Promise<ResetRequestOutcome> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { kind: "invalid_email" };
  try {
    const accepted = await send(email);
    const expiresInMinutes =
      accepted?.expiresInMinutes ?? DEFAULT_EXPIRES_IN_MINUTES;
    return { kind: "sent", expiresInMinutes };
  } catch (error) {
    return failureOutcome(error);
  }
}
