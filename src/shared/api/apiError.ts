export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly requestId?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Translate = (
  key: string,
  vars?: Record<string, string | number>,
) => string;

/** literal message keys for the statuses that always read the same */
const STATUS_KEYS: Record<number, string> = {
  0: "common.error_network",
  401: "common.error_session_expired",
  403: "common.error_session_expired",
  404: "common.error_not_found",
  429: "common.error_too_many",
};

export function resolveApiErrorMessage(
  err: unknown,
  t: Translate,
  fallbackKey: string,
): string {
  if (!(err instanceof ApiError)) return t(fallbackKey);
  const exact = STATUS_KEYS[err.status];
  if (exact !== undefined) return t(exact);
  if (err.status >= 500) return t("common.error_server");
  return t(fallbackKey);
}
