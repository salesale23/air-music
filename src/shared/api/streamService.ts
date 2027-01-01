// Streaming fetch wrapper prepared for future live sources (YouTube/Spotify/SoundCloud direct).
// Renderer fetch() cannot set the forbidden User-Agent header, so the chosen UA is sent
// as x-air-user-agent; the Electron main process converts it into a real User-Agent
// (see electron/main.ts webRequest interceptor, which also accepts x-air-user-agent).

export const USER_AGENTS: readonly string[] = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7; rv:133.0) Gecko/20100101 Firefox/133.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
];

const RANGE_PROBE_STATUSES: ReadonlySet<number> = new Set([405, 501]);

let cursor = 0;

function agentAt(index: number): string {
  return USER_AGENTS[index % USER_AGENTS.length] ?? USER_AGENTS[0];
}

export function nextUserAgent(): string {
  const agent = agentAt(cursor);
  cursor = (cursor + 1) % USER_AGENTS.length;
  return agent;
}

export function peekUserAgent(): string {
  return agentAt(cursor);
}

export function resetUserAgentRotator(): void {
  cursor = 0;
}

export interface RotatedFetchOptions {
  userAgent?: string;
  rotate?: boolean;
}

function chosenAgent(options: RotatedFetchOptions): string {
  return (
    options.userAgent ??
    (options.rotate === false ? peekUserAgent() : nextUserAgent())
  );
}

function agentHeaders(init: HeadersInit | undefined, agent: string): Headers {
  const headers = new Headers(init);
  if (!headers.has("User-Agent")) headers.set("User-Agent", agent);
  if (!headers.has("x-air-user-agent")) headers.set("x-air-user-agent", agent);
  return headers;
}

export async function fetchWithRotatedUserAgent(
  input: string | URL | Request,
  init: RequestInit = {},
  options: RotatedFetchOptions = {},
): Promise<Response> {
  const finalInit: RequestInit = {
    ...init,
    headers: agentHeaders(init.headers, chosenAgent(options)),
  };
  if (typeof Request !== "undefined" && input instanceof Request) {
    return fetch(new Request(input, finalInit));
  }
  return fetch(input as string | URL, finalInit);
}

async function acceptsRange(
  url: string,
  signal?: AbortSignal,
): Promise<boolean> {
  const ranged = await fetchWithRotatedUserAgent(url, {
    headers: { Range: "bytes=0-0" },
    signal,
  });
  return ranged.ok || ranged.status === 206;
}

export async function isStreamReachable(
  url: string,
  signal?: AbortSignal,
): Promise<boolean> {
  try {
    const head = await fetchWithRotatedUserAgent(url, {
      method: "HEAD",
      signal,
    });
    if (head.ok) return true;
    if (!RANGE_PROBE_STATUSES.has(head.status)) return false;
    return await acceptsRange(url, signal);
  } catch {
    return false;
  }
}

export const streamService = {
  fetchWithRotatedUserAgent,
  nextUserAgent,
  peekUserAgent,
  isStreamReachable,
};
