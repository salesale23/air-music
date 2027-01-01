import { rethrowIfAborted } from "@/shared/utils/abort";

export type SpotifyEntityType = "playlist" | "album" | "track";

const ENTITY_TYPES: readonly SpotifyEntityType[] = [
  "playlist",
  "album",
  "track",
];

// Path shapes accepted from open.spotify.com share links.
const PATH_PATTERN = /(?:embed\/)?(playlist|album|track)\/([a-zA-Z0-9]+)/;
const ID_PATTERN = /^[a-zA-Z0-9]+$/;
const INVALID_URL_MESSAGE = "Spotify playlist URL is invalid.";
const DEFAULT_TYPE: SpotifyEntityType = "playlist";
const SHORT_LINK_HOST = "spotify.link";
const REDIRECT_MODE = "follow";
const REQUEST_METHOD = "GET";

function asEntityType(
  value: string | undefined,
): SpotifyEntityType | undefined {
  return ENTITY_TYPES.find((type) => type === value);
}

function typeFromSegments(segments: string[]): SpotifyEntityType {
  const found = segments.map(asEntityType).find((type) => type !== undefined);
  return found ?? DEFAULT_TYPE;
}

function parseUrl(rawUrl: string): URL {
  try {
    return new URL(rawUrl.trim());
  } catch {
    throw new Error(INVALID_URL_MESSAGE);
  }
}

function parseEntity(url: URL): { type: SpotifyEntityType; id: string } {
  const match = url.pathname.match(PATH_PATTERN);
  const matchedType = asEntityType(match?.[1]);
  if (matchedType && match?.[2]) {
    return { type: matchedType, id: match[2] };
  }

  const segments = url.pathname.split("/").filter(Boolean);
  const id = segments.at(-1);
  if (id && ID_PATTERN.test(id)) {
    return { type: typeFromSegments(segments), id };
  }
  throw new Error(INVALID_URL_MESSAGE);
}

export function parseSpotifyUrl(rawUrl: string): {
  type: SpotifyEntityType;
  id: string;
} {
  return parseEntity(parseUrl(rawUrl));
}

function isShortLink(hostname: string): boolean {
  return hostname.includes(SHORT_LINK_HOST);
}

async function followShortLink(
  link: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const response = await fetch(link, {
    redirect: REDIRECT_MODE,
    method: REQUEST_METHOD,
    signal,
  });
  if (!response.url || response.url.includes(SHORT_LINK_HOST)) return null;
  return response.url;
}

export async function resolveSpotifyUrl(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<string> {
  const trimmed = rawUrl.trim();
  try {
    const url = new URL(trimmed);
    if (isShortLink(url.hostname)) {
      const resolved = await followShortLink(trimmed, signal);
      if (resolved) return resolved;
    }
  } catch {
    rethrowIfAborted(signal);
  }
  return trimmed;
}
