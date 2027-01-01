import { rethrowIfAborted } from "@/shared/utils/abort";

/** fetches and reads a response; a network or parsing failure answers undefined unless aborted */
async function fetchAndRead<T>(
  url: string,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
): Promise<T | undefined> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    rethrowIfAborted(init.signal);
    return undefined;
  }
  if (!response.ok) return undefined;
  try {
    return await read(response);
  } catch {
    rethrowIfAborted(init.signal);
    return undefined;
  }
}

export function tryFetchJson(
  url: string,
  init: RequestInit = {},
): Promise<unknown> {
  return fetchAndRead(
    url,
    init,
    async (response) => (await response.json()) as unknown,
  );
}

export function tryFetchText(
  url: string,
  init: RequestInit = {},
): Promise<string | undefined> {
  return fetchAndRead(url, init, (response) => response.text());
}
