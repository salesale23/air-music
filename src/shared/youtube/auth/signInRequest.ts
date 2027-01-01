const EVENTS = {
  signInRequired: "youtube-auth:required",
  authChanged: "youtube-auth:changed",
} as const;

const BOT_CHECK_PATTERN =
  /confirm you.re not a bot|LOGIN_REQUIRED|sign-in is required/i;

export function isBotCheckError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return BOT_CHECK_PATTERN.test(message);
}

let declined = false;

/** the user waved off the sign-in prompt; do not ask again this session */
export function declineYoutubeSignIn(): void {
  declined = true;
}

export function isYoutubeSignInDeclined(): boolean {
  return declined;
}

export function requestYoutubeSignIn(): void {
  globalThis.dispatchEvent?.(new Event(EVENTS.signInRequired));
}

function on(event: string, listener: () => void): () => void {
  globalThis.addEventListener?.(event, listener);
  return () => globalThis.removeEventListener?.(event, listener);
}

export function onYoutubeSignInRequested(listener: () => void): () => void {
  return on(EVENTS.signInRequired, listener);
}

export function onYoutubeAuthChanged(listener: () => void): () => void {
  return on(EVENTS.authChanged, listener);
}
