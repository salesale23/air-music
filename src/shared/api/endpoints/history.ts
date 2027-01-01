import { call } from "../call";
import { withCatalogTracks } from "../catalogTracks";
import type {
  DailyMixesResponse,
  MostSavedResponse,
  MostSavedType,
  PlaybackHistoryResponse,
  PopularAlbumsResponse,
  PopularTimeWindow,
  PopularTracksResponse,
  RecordPlaybackEventRequest,
} from "@/shared/contracts";

export const historyApi = {
  async recordPlaybackEvent(
    payload: RecordPlaybackEventRequest,
  ): Promise<void> {
    await call("POST /v1/me/history", { body: payload });
  },

  getHistory(cursor?: string, limit = 30): Promise<PlaybackHistoryResponse> {
    return call("GET /v1/me/history", { query: { limit, cursor } });
  },

  getPopularTracks(
    window: PopularTimeWindow = "7d",
    limit = 50,
  ): Promise<PopularTracksResponse> {
    return call("GET /v1/charts/tracks", { query: { window, limit } });
  },

  getPopularAlbums(
    window: PopularTimeWindow = "7d",
    limit = 20,
  ): Promise<PopularAlbumsResponse> {
    return call("GET /v1/charts/albums", { query: { window, limit } });
  },

  getMostSaved(
    type: MostSavedType = "all",
    limit = 20,
  ): Promise<MostSavedResponse> {
    return call("GET /v1/charts/saved", { query: { type, limit } });
  },

  // the mixes say which tracks; what they are is read from the catalogs, all mixes in one go
  async getDailyMixes(): Promise<DailyMixesResponse> {
    const mixes = await call("GET /v1/me/mixes");
    const resolved = await withCatalogTracks(
      mixes.items.flatMap((mix) => mix.tracks),
    );
    const remaining = [...resolved];
    const items = mixes.items.map((mix) => ({
      ...mix,
      tracks: remaining.splice(0, mix.tracks.length),
    }));
    return { ...mixes, items };
  },
};
