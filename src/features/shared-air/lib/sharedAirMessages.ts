const UNKNOWN_REASON = "shared_air.error_unknown";

/** why a host start or a guest join was refused -> the text to show */
const JOIN_REFUSAL_TEXT: Record<string, string> = {
  busy: "shared_air.error_busy",
  full: "shared_air.error_full",
  timeout: "shared_air.error_timeout",
  rejected: "shared_air.error_rejected",
  cancelled: "shared_air.error_cancelled",
  bad_name: "shared_air.error_bad_name",
  bad_code: "shared_air.error_bad_code",
  no_account: "shared_air.error_no_account",
  no_bridge: "shared_air.error_connect_failed",
  connect_failed: "shared_air.error_connect_failed",
};

export function sharedAirJoinErrorKey(error: string): string {
  const text = JOIN_REFUSAL_TEXT[error];
  return text ?? UNKNOWN_REASON;
}

/** why the host turned a guest request down (or it never got there) -> the text to show */
const REQUEST_REFUSAL_TEXT: Record<string, string> = {
  not_owner: "shared_air.error_not_owner",
  guest_limit: "shared_air.error_guest_limit",
  rate_limited: "shared_air.error_rate_limited",
  queue_full: "shared_air.error_queue_full",
  not_found: "shared_air.error_not_found",
  bad_track: "shared_air.error_bad_track",
  send_failed: "shared_air.error_send_failed",
  not_joined: "shared_air.error_not_joined",
  not_member: "shared_air.error_rejected",
  timeout: "shared_air.error_timeout",
  busy: "shared_air.error_busy_request",
};

export function sharedAirResultKey(reason: string | undefined): string {
  const text = reason ? REQUEST_REFUSAL_TEXT[reason] : undefined;
  return text || UNKNOWN_REASON;
}
