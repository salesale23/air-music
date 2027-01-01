import { clientCatalog } from "../clientCatalog";
import { ApiError } from "../apiError";
import { request } from "../http/request";
import { rememberRadioOrigin } from "../radioOrigin";
import { withCatalogTracks } from "../catalogTracks";
import { log } from "@/shared/utils/logger";
import type {
  AlbumDetails,
  ArtistDetails,
  CatalogPlaylistDetails,
  RadioResponse,
  SearchResponse,
  SearchType,
  TrackDetails,
} from "@/shared/contracts";

export type RadioSource = "air" | "youtube" | "soundcloud";
export type RadioResult = RadioResponse & { source: RadioSource };

const RADIO_TIMEOUT_MS = 8000;
const RADIO_DEFAULT_K = 19;
const FALLBACK_REPORT_TRACKS = 50;
const FALLBACK_REASON_LIMIT = 200;

function describeFailure(error: unknown): string {
  if (error instanceof ApiError) {
    return `${error.status} ${error.code ?? error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** drops tracks the caller has already heard in this session */
function dropHeard(
  response: RadioResponse,
  heard: ReadonlySet<string>,
): RadioResponse {
  return { items: response.items.filter((item) => !heard.has(item.id)) };
}

function fallbackProvider(seedId: string): RadioSource {
  return seedId.startsWith("sc:") ? "soundcloud" : "youtube";
}

function reportFallback(
  seedId: string,
  stationId: string,
  provider: RadioSource,
  reason: string,
  trackIds: string[],
): void {
  request({
    method: "POST",
    path: `/v1/me/radio/${encodeURIComponent(seedId)}/fallbacks`,
    body: JSON.stringify({
      stationId,
      provider,
      reason: reason.slice(0, FALLBACK_REASON_LIMIT) || "unknown",
      trackIds: trackIds.slice(0, FALLBACK_REPORT_TRACKS),
    }),
    timeoutMs: RADIO_TIMEOUT_MS,
  }).catch((error: unknown) =>
    log(
      "yellow",
      "radio source",
      `could not record the fallback: ${describeFailure(error)}`,
    ),
  );
}

// the catalog is read on the client only; the api has no catalog routes
export const catalogApi = {
  search(
    q: string,
    type: SearchType = "all",
    onPartial?: (items: SearchResponse["items"]) => void,
  ): Promise<SearchResponse> {
    return clientCatalog.search(q, type, onPartial);
  },

  getTrack(id: string): Promise<TrackDetails> {
    return clientCatalog.getTrack(id);
  },

  getRadio(
    id: string,
    options?: { history?: string[]; k?: number },
  ): Promise<RadioResult> {
    const heard = new Set(options?.history ?? []);
    const startedAt = performance.now();

    const fromFallback = (reason: string): Promise<RadioResult> =>
      clientCatalog.getRadio(id, options?.k).then((response) => {
        const kept = dropHeard(response, heard);
        const stationId = crypto.randomUUID();
        const trackIds = kept.items.map((item) => item.id);
        const provider = fallbackProvider(id);
        rememberRadioOrigin(trackIds, `${provider}:${stationId}`);
        log(
          "yellow",
          "radio source",
          `${provider} fallback for ${id}: ${kept.items.length} tracks (air radio: ${reason})`,
        );
        reportFallback(id, stationId, provider, reason, trackIds);
        return { ...kept, source: provider };
      });

    const query = new URLSearchParams({
      k: String(options?.k ?? RADIO_DEFAULT_K),
    });
    if (heard.size > 0) query.set("exclude", [...heard].join(","));
    return (
      request({
        method: "GET",
        path: `/v1/me/radio/${encodeURIComponent(id)}?${query.toString()}`,
        timeoutMs: RADIO_TIMEOUT_MS,
      }) as Promise<RadioResponse & { stationId?: string }>
    )
      .then(async (response) => {
        if (response.items.length === 0) return fromFallback("empty answer");
        // the station picks the tracks; what they are comes from the catalogs by id
        const kept = dropHeard(response, heard);
        kept.items = await withCatalogTracks(kept.items);
        if (response.stationId) {
          rememberRadioOrigin(
            kept.items.map((item) => item.id),
            `air:${response.stationId}`,
          );
        }
        log(
          "green",
          "radio source",
          `air radio for ${id}: ${kept.items.length} tracks in ${Math.round(performance.now() - startedAt)} ms`,
        );
        return { ...kept, source: "air" as const };
      })
      .catch((error: unknown) => fromFallback(describeFailure(error)));
  },

  getAlbum(id: string): Promise<AlbumDetails> {
    return clientCatalog.getAlbum(id);
  },

  getArtistImage(id: string): Promise<string | undefined> {
    return clientCatalog.getArtistImage(id);
  },

  getArtist(id: string): Promise<ArtistDetails> {
    return clientCatalog.getArtist(id);
  },

  getPlaylist(id: string): Promise<CatalogPlaylistDetails> {
    return clientCatalog.getPlaylist(id);
  },
};
