import { ApiError } from "@/shared/api";

/** maps a failed auth call to a translation key via the caller's code table. */
export function authErrorKey(
  error: unknown,
  keys: Record<string, string>,
): string {
  if (error instanceof ApiError && error.code && keys[error.code]) {
    return keys[error.code]!;
  }
  if (error instanceof ApiError && error.status === 0) {
    return "login.link.errors.offline";
  }
  return "login.link.errors.unknown";
}
