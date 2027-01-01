import { asArray } from "@air/shared/json";

/**
 * Visitor data is tied to the caller's IP and stays valid for roughly six hours.
 * It is read from youtube.com/sw.js_data and cached with a failure cooldown.
 */

const VISITOR_PATTERN = /Cg[s-v][A-Za-z0-9_-]{20,}(?:%3D|=){0,2}/;
const SW_JS_DATA_URL = "https://www.youtube.com/sw.js_data";
const FETCH_TIMEOUT_MS = 8_000;
const FAILURE_COOLDOWN_MS = 60_000;
const TTL_MS = 5.5 * 60 * 60 * 1000;

function visitorFromJsonPayload(text: string): string | null {
  try {
    const jsonText = text.startsWith(")]}'") ? text.slice(text.indexOf("\n") + 1) : text;
    const parsed = JSON.parse(jsonText) as unknown;
    const slot = asArray(asArray(asArray(asArray(asArray(parsed)[0])[2])[0])[0])[13];
    return typeof slot === "string" && VISITOR_PATTERN.test(slot) ? slot : null;
  } catch {
    return null;
  }
}

export function parseVisitorData(swJsData: string): string | null {
  return visitorFromJsonPayload(swJsData) ?? swJsData.match(VISITOR_PATTERN)?.[0] ?? null;
}

export interface VisitorDataStoreOptions {
  fetch?: (input: string, init: RequestInit) => Promise<Response>;
  userAgent?: string;
  log?: (message: string, error?: unknown) => void;
}

export interface VisitorDataStore {
  get(): Promise<string>;
  reset(): void;
}

export function createVisitorDataStore(options: VisitorDataStoreOptions = {}): VisitorDataStore {
  const send = options.fetch ?? ((input: string, init: RequestInit) => fetch(input, init));
  let cached: { value: string; expiresAt: number } | null = null;
  let inFlight: Promise<string> | null = null;
  let lastFailureAt = 0;

  const load = async (): Promise<string> => {
    try {
      const response = await send(SW_JS_DATA_URL, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: options.userAgent ? { "user-agent": options.userAgent } : {},
      });
      if (!response.ok) throw new Error(`sw.js_data returned ${response.status}`);
      const value = parseVisitorData(await response.text());
      if (!value) throw new Error("no visitor data in sw.js_data");
      lastFailureAt = 0;
      cached = { value, expiresAt: Date.now() + TTL_MS };
      options.log?.(`visitor data ready: ${value.slice(0, 16)}…`);
      return value;
    } catch (error) {
      lastFailureAt = Date.now();
      options.log?.("visitor data fetch failed", error);
      return cached?.value ?? "";
    } finally {
      inFlight = null;
    }
  };

  return {
    get() {
      const now = Date.now();
      if (cached && cached.expiresAt > now) return Promise.resolve(cached.value);
      if (inFlight) return inFlight;
      if (now - lastFailureAt < FAILURE_COOLDOWN_MS) return Promise.resolve(cached?.value ?? "");
      inFlight = load();
      return inFlight;
    },
    reset() {
      cached = null;
      lastFailureAt = 0;
    },
  };
}