import type { ImportSource } from "@/shared/contracts";
import { isYoutubeHost } from "@/shared/youtube";
import { normalizeImportUrl } from "./shared/url";
import { createTranslatorSync, getStoredLocale } from "@/languages";

const ERROR_CLASS_NAME = "ImportUrlError";
const SPOTIFY_HOSTS = ["open.spotify.com", "spotify.com", "spotify.link"];
const APPLE_MUSIC_HOSTS = [
  "music.apple.com",
  "geo.music.apple.com",
  "itunes.apple.com",
];

// Protocol, host suffix and source tokens used while classifying links.
const HTTPS_PROTOCOL = "https:";
const HTTP_PROTOCOL = "http:";
const WWW_PREFIX = /^www\./;
const EMPTY_HOST = "";
const SOUNDCLOUD_DOMAIN = "soundcloud.com";
const SPOTIFY_SUFFIX = ".spotify.com";
const DEEZER_DOMAIN = "deezer.com";
const APPLE_MUSIC_SUFFIX = ".music.apple.com";

const YOUTUBE_SOURCE = "youtube";
const SOUNDCLOUD_SOURCE = "soundcloud";
const SPOTIFY_SOURCE = "spotify";
const DEEZER_SOURCE = "deezer";
const APPLE_MUSIC_SOURCE = "apple_music";

// Translation keys for every rejection path.
const ABSOLUTE_URL_KEY = "import.error_url_absolute";
const URL_SCHEME_KEY = "import.error_url_scheme";
const UNSUPPORTED_HOST_KEY = "import.error_unsupported_host";

export class ImportUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = ERROR_CLASS_NAME;
  }
}

function failImport(key: string, host?: string): ImportUrlError {
  const translate = createTranslatorSync(getStoredLocale());
  const message =
    host === undefined ? translate(key) : translate(key, { host });
  return new ImportUrlError(message);
}

function hostMatches(host: string, suffix: string): boolean {
  return host === suffix || host.endsWith(`.${suffix}`);
}

function parseImportUrl(rawUrl: string): URL {
  try {
    return new URL(normalizeImportUrl(rawUrl));
  } catch {
    throw failImport(ABSOLUTE_URL_KEY);
  }
}

function requireWebProtocol(url: URL): void {
  const webProtocol =
    url.protocol === HTTPS_PROTOCOL || url.protocol === HTTP_PROTOCOL;
  if (!webProtocol) throw failImport(URL_SCHEME_KEY);
}

function sourceForHost(host: string): ImportSource | null {
  if (isYoutubeHost(host)) return YOUTUBE_SOURCE;
  if (hostMatches(host, SOUNDCLOUD_DOMAIN)) return SOUNDCLOUD_SOURCE;
  if (SPOTIFY_HOSTS.includes(host) || host.endsWith(SPOTIFY_SUFFIX)) {
    return SPOTIFY_SOURCE;
  }
  if (hostMatches(host, DEEZER_DOMAIN)) return DEEZER_SOURCE;
  if (APPLE_MUSIC_HOSTS.includes(host) || host.endsWith(APPLE_MUSIC_SUFFIX)) {
    return APPLE_MUSIC_SOURCE;
  }
  return null;
}

export function detectImportSource(rawUrl: string): ImportSource {
  const url = parseImportUrl(rawUrl);
  requireWebProtocol(url);
  const host = url.hostname.toLowerCase().replace(WWW_PREFIX, EMPTY_HOST);
  const source = sourceForHost(host);
  if (source !== null) return source;
  throw failImport(UNSUPPORTED_HOST_KEY, host);
}
