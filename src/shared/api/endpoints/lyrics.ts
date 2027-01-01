import { ApiError } from "../apiError";
import { getValidAccessToken } from "../auth-session";
import { getApiBaseUrl } from "../baseUrl";
import { heldEdgeKey } from "../edgeKey";
import { CLIENT_HEADERS } from "../http/clientHeaders";
import { call } from "../call";
import { buildRoute } from "../route";
import { instrumentalAnswer, readLyricsEvents } from "./lyricsEvents";
import type {
  ApiBody,
  LyricsSearchResult,
  LyricsStreamEvent,
} from "@/shared/contracts";

const LYRICS_CONNECT_TIMEOUT_MS = 12000;
const REPORT_TEXT_LIMIT = 300;

type LyricsReport = Omit<
  ApiBody<"PUT /v1/me/lyrics/reports/:id">,
  "title" | "artist" | "durationMs"
>;

type LyricsHint = { title: string; artist: string; durationMs?: number };

function positiveDuration(durationMs: number | undefined): number | undefined {
  return durationMs && durationMs > 0 ? Math.round(durationMs) : undefined;
}

function hintQuery(hint: LyricsHint) {
  const durationMs = positiveDuration(hint.durationMs);
  return {
    title: hint.title.trim(),
    artist: hint.artist.trim(),
    durationMs: durationMs === undefined ? undefined : String(durationMs),
  };
}

function isMissingLyrics(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.status === 404 &&
    err.code === "LYRICS_NOT_FOUND"
  );
}

function connectHeaders(
  edgeKey: string | null | undefined,
  accessToken: string | null | undefined,
  heldEtag: string | undefined,
): Record<string, string> {
  return {
    ...CLIENT_HEADERS,
    ...(edgeKey ? { "x-air-edge": edgeKey } : {}),
    Accept: "application/json, text/event-stream",
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    ...(heldEtag ? { "If-None-Match": heldEtag } : {}),
  };
}

async function connect(
  path: string,
  signal: AbortSignal | undefined,
  heldEtag: string | undefined,
): Promise<Response> {
  const accessToken = await getValidAccessToken();
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), LYRICS_CONNECT_TIMEOUT_MS);
  const combined = signal
    ? AbortSignal.any([signal, timeout.signal])
    : timeout.signal;
  try {
    return await fetch(`${getApiBaseUrl()}${path}`, {
      credentials: "include",
      signal: combined,
      headers: connectHeaders(heldEdgeKey(), accessToken, heldEtag),
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    if (timeout.signal.aborted) {
      throw new ApiError(0, "Lyrics request timed out.", "TIMEOUT_ERROR");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function validatorEvent(res: Response): LyricsStreamEvent | null {
  const etag = res.headers.get("etag");
  return etag ? { type: "validator", etag } : null;
}

export const lyricsApi = {
  async searchLyrics(
    hint: LyricsHint,
    signal?: AbortSignal,
  ): Promise<LyricsSearchResult | null> {
    try {
      const answer = await call(
        "GET /v1/me/lyrics/search",
        { query: hintQuery(hint) },
        { signal },
      );
      return answer as unknown as LyricsSearchResult;
    } catch (err) {
      if (isMissingLyrics(err)) return null;
      throw err;
    }
  },

  async reportLyrics(
    track: { id: string; title: string; artist: string; durationMs?: number },
    report: LyricsReport,
  ): Promise<void> {
    const durationMs = positiveDuration(track.durationMs);
    await call("PUT /v1/me/lyrics/reports/:id", {
      params: { id: track.id },
      body: {
        ...report,
        title: track.title.trim().slice(0, REPORT_TEXT_LIMIT),
        artist: track.artist.trim().slice(0, REPORT_TEXT_LIMIT),
        ...(durationMs !== undefined ? { durationMs } : {}),
      },
    });
  },

  async lyricsChangesSince(
    since: string,
    signal?: AbortSignal,
  ): Promise<{ ids: string[]; now: string; reset: boolean }> {
    return call("GET /v1/me/lyrics/changes", { query: { since } }, { signal });
  },

  async *streamLyrics(
    id: string,
    signal?: AbortSignal,
    _hint?: LyricsHint,
    heldEtag?: string,
  ): AsyncGenerator<LyricsStreamEvent> {
    const { path } = buildRoute("GET /v1/tracks/:id/lyrics", {
      params: { id },
      query: {},
    });
    const res = await connect(path, signal, heldEtag);

    if (res.status === 304) {
      yield { type: "unchanged" };
      return;
    }
    if (!res.ok || !res.body) {
      const requestId = res.headers?.get?.("x-request-id") ?? undefined;
      throw new ApiError(res.status, res.statusText, undefined, requestId);
    }
    const validator = validatorEvent(res);
    if (validator) yield validator;
    if (res.headers.get("content-type")?.includes("application/json")) {
      yield instrumentalAnswer(await res.json());
      return;
    }
    yield* readLyricsEvents(res.body);
  },
};
