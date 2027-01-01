import { rethrowIfAborted } from "@/shared/utils/abort";

// Host aliases that SoundCloud serves under the main domain.
const WEB_ALIAS_HOSTS = new Set([
  "www.soundcloud.com",
  "m.soundcloud.com",
  "mobi.soundcloud.com",
]);

// URL tokens and markers for SoundCloud link detection.
const CANONICAL_HOST = "soundcloud.com";
const EMPTY_QUERY = "";
const HTTP_PREFIX = "http://";
const HTTPS_PREFIX = "https://";
const ON_HOST = "on.soundcloud.com";
const PROFILE_MARKER = "soundcloud.com/";
const REDIRECT_MODE = "follow";
const LIKES_SEGMENT = "likes";
const EMPTY_SEGMENT = "";
const PATH_SEPARATOR = "/";
const EDGE_SLASHES = /^\/+|\/+$/g;

export function canonicalSoundCloudUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (WEB_ALIAS_HOSTS.has(parsed.hostname.toLowerCase())) {
      parsed.hostname = CANONICAL_HOST;
    }
    parsed.search = EMPTY_QUERY;
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const hasWebScheme = (url: string): boolean =>
  url.startsWith(HTTP_PREFIX) || url.startsWith(HTTPS_PREFIX);

const needsRedirectProbe = (url: string): boolean =>
  url.includes(ON_HOST) || !url.includes(PROFILE_MARKER);

async function followRedirect(
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  try {
    const response = await fetch(url, { redirect: REDIRECT_MODE, signal });
    return response.url || url;
  } catch {
    rethrowIfAborted(signal);
    return url;
  }
}

export async function resolveSoundCloudUrl(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<string> {
  let url = rawUrl.trim();
  if (!hasWebScheme(url)) {
    url = `https://${url}`;
  }
  if (needsRedirectProbe(url)) {
    url = await followRedirect(url, signal);
  }
  return canonicalSoundCloudUrl(url);
}

export function isSoundCloudLikesUrl(canonicalUrl: string): boolean {
  const [, secondSegment] = soundCloudPathParts(canonicalUrl);
  return (
    secondSegment !== undefined && secondSegment.toLowerCase() === LIKES_SEGMENT
  );
}

export function soundCloudPathParts(canonicalUrl: string): string[] {
  const path = new URL(canonicalUrl).pathname;
  return path.replace(EDGE_SLASHES, EMPTY_SEGMENT).split(PATH_SEPARATOR);
}
