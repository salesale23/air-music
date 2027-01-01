export function statusOf(err: unknown): number | undefined {
  const raw = (err as { status?: unknown } | null | undefined)?.status;
  return typeof raw === "number" ? raw : undefined;
}

/** 0 (no response at all) or a 5xx: the request never got a healthy answer */
export function isConnectivityFailure(err: unknown): boolean {
  const code = statusOf(err);
  if (code === undefined) return false;
  return code === 0 || code >= 500;
}

const HTTP_5XX = /^HTTP 5\d\d$/;

// the api health check got an http 5xx back: the servers are down, the user's connection works
export function isServerOutage(
  checks: { id: string; detail?: string }[],
): boolean {
  return checks.some(
    (check) => check.id === "api" && HTTP_5XX.test(check.detail ?? ""),
  );
}

export function stripQuery(path: string): string {
  const query = path.indexOf("?");
  return query < 0 ? path : path.substring(0, query);
}

const MEDIA_ACTIONS = new Set(["playback", "lyrics"]);

/** /v1/tracks/<id>/playback and .../lyrics are media fetches, not API health */
export function isPlaybackPath(path: string): boolean {
  const [, version, resource, trackId, action] = stripQuery(path).split("/");
  return (
    version === "v1" &&
    resource === "tracks" &&
    Boolean(trackId) &&
    action !== undefined &&
    MEDIA_ACTIONS.has(action)
  );
}
