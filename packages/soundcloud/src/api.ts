import { createClientIdStore, type ClientIdStore, type FetchLike } from "./clientId";

/** The public api the SoundCloud web player uses. */

export const SOUNDCLOUD_API = "https://api-v2.soundcloud.com";

export interface SoundCloudRequestOptions {
  signal?: AbortSignal;
}

export interface SoundCloudApi {
  request(
    pathOrUrl: string,
    params?: Record<string, string>,
    options?: SoundCloudRequestOptions,
  ): Promise<Response>;
  fetch: FetchLike;
  clientId: ClientIdStore;
}

export interface SoundCloudApiOptions {
  fetch?: FetchLike;
  clientId?: string;
}

export const SOUNDCLOUD_BROWSER_HEADERS: Record<string, string> = {
  accept: "application/json, text/plain, */*",
  "accept-language": "en-US,en;q=0.9",
  "x-air-user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

function apiUrlWithId(pathOrUrl: string, params: Record<string, string>, clientId: string): string {
  const url = new URL(pathOrUrl, SOUNDCLOUD_API);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  url.searchParams.set("client_id", clientId);
  return url.toString();
}

export function createSoundCloudApi(options: SoundCloudApiOptions = {}): SoundCloudApi {
  const fetchFn: FetchLike = options.fetch ?? ((input, init) => fetch(input, init));
  const clientId = createClientIdStore(fetchFn);
  return {
    fetch: fetchFn,
    clientId,
    async request(pathOrUrl, params = {}, { signal } = {}) {
      let id = await clientId.get(options.clientId, signal);
      let response = await fetchFn(apiUrlWithId(pathOrUrl, params, id), {
        headers: SOUNDCLOUD_BROWSER_HEADERS,
        signal,
      });
      if (response.status === 401 || response.status === 403) {
        const refreshed = await clientId.refresh(id, signal);
        if (refreshed) {
          id = refreshed;
          response = await fetchFn(apiUrlWithId(pathOrUrl, params, id), {
            headers: SOUNDCLOUD_BROWSER_HEADERS,
            signal,
          });
        }
      }
      if (response.ok) clientId.remember(id);
      return response;
    },
  };
}