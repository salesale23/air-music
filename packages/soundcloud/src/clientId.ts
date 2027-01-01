import { rethrowIfAborted } from "@air/shared/abort";

/**
 * SoundCloud's web-player client id rotates every few weeks.
 * It is read from the scripts of soundcloud.com and remembered in memory;
 * a 401/403 answer asks for a fresh one.
 */

const HOME_URL = "https://soundcloud.com";
const SCRIPT_SRC = /src="((?:https:)?\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g;
const CLIENT_ID_IN_BUNDLE = /client_id\s*[:=]\s*"([a-zA-Z0-9]{32})"/;

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ClientIdStore {
  get(configured?: string, signal?: AbortSignal): Promise<string>;
  refresh(rejected: string, signal?: AbortSignal): Promise<string | undefined>;
  remember(clientId: string): void;
  reset(): void;
}

function bundleUrlsFromHome(html: string): string[] {
  const urls: string[] = [];
  for (const match of html.matchAll(SCRIPT_SRC)) {
    const src = match[1]!;
    urls.push(src.startsWith("//") ? `https:${src}` : src);
  }
  return urls;
}

async function fetchBodyText(fetchFn: FetchLike, url: string, init: RequestInit): Promise<string | undefined> {
  try {
    const response = await fetchFn(url, init);
    return response.ok ? await response.text() : undefined;
  } catch {
    rethrowIfAborted(init.signal);
    return undefined;
  }
}

export function createClientIdStore(fetchFn: FetchLike): ClientIdStore {
  let cachedId: string | undefined;

  const discover = async (signal?: AbortSignal): Promise<string | undefined> => {
    const html = await fetchBodyText(fetchFn, HOME_URL, {
      headers: { accept: "text/html,application/xhtml+xml" },
      signal,
    });
    const candidates = html ? bundleUrlsFromHome(html).reverse() : [];
    for (const scriptUrl of candidates) {
      const found = (await fetchBodyText(fetchFn, scriptUrl, { signal }))?.match(CLIENT_ID_IN_BUNDLE)?.[1];
      if (found) {
        cachedId = found;
        return found;
      }
    }
    return undefined;
  };

  return {
    async get(configured, signal) {
      if (configured?.trim()) return configured.trim();
      if (cachedId) return cachedId;
      const discovered = await discover(signal);
      if (!discovered) throw new Error("SoundCloud is unavailable right now, try again later.");
      return discovered;
    },
    async refresh(rejected, signal) {
      if (cachedId === rejected) cachedId = undefined;
      const discovered = await discover(signal);
      return discovered && discovered !== rejected ? discovered : undefined;
    },
    remember(clientId) {
      cachedId = clientId;
    },
    reset() {
      cachedId = undefined;
    },
  };
}