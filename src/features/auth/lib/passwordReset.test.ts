import { describe, it, expect, vi } from "vitest";
import {
  ApiError as ApiFailure,
  HumanCheckCancelledError as HumanCheckAbort,
} from "@/shared/api";
import { requestResetLink as requestReset } from "./passwordReset";

vi.mock("@/features/player", () => {
  const stopAndClear = async () => undefined;
  return { playerEngine: { stopAndClear } };
});

function makeApiError(httpStatus: number, reason?: string): ApiFailure {
  return new ApiFailure(httpStatus, "x", reason);
}

const SUITE = "requestResetLink";
const T_EMAIL =
  "sends the trimmed, lowercased email and reports the link's lifetime";
const T_INVALID = "does not call the api for an invalid email";
const T_RATE = "turns a 429 into the rate limit message";
const T_HUMAN = "maps the human check and server failures like sign-in";

describe(SUITE, () => {
  it(T_EMAIL, async () => {
    const sender = vi.fn().mockResolvedValue({ expiresInMinutes: 30 });
    const outcome = await requestReset("  Alice@Example.COM ", sender);
    expect(outcome).toEqual({ kind: "sent", expiresInMinutes: 30 });
    expect(sender).toHaveBeenCalledWith("alice@example.com");
  });

  it(T_INVALID, async () => {
    const sender = vi.fn();
    const outcome = await requestReset("nope", sender);
    expect(outcome).toEqual({ kind: "invalid_email" });
    expect(sender).not.toHaveBeenCalled();
  });

  it(T_RATE, async () => {
    const sender = vi.fn().mockRejectedValue(makeApiError(429, "RATE_LIMITED"));
    const outcome = await requestReset("a@b.co", sender);
    expect(outcome).toMatchObject({ kind: "error", code: "rate_limited" });
  });

  it(T_HUMAN, async () => {
    const matrix: [unknown, string][] = [
      [new HumanCheckAbort(), "human_check_cancelled"],
      [makeApiError(403, "TURNSTILE_INVALID"), "human_check_failed"],
      [makeApiError(503, "MAIL_UNAVAILABLE"), "server_error"],
      [makeApiError(0), "server_unavailable"],
    ];
    for (const [failure, expectedCode] of matrix) {
      const sender = vi.fn().mockRejectedValue(failure);
      const outcome = await requestReset("a@b.co", sender);
      expect(outcome).toMatchObject({ kind: "error", code: expectedCode });
    }
  });
});
