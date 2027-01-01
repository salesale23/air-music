import { call } from "../call";
import { isLocalTrackId } from "@/shared/media/local";
import { waveBatchOf } from "../radioOrigin";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import type {
  LikedTracksPage,
  SavedArtists,
  SavedCollections,
  Track as ContractTrack,
} from "@/shared/contracts";

type CollectionKind = "albums" | "artists" | "playlists";

const SAVED_URL: Record<CollectionKind, string> = {
  artists: "PUT /v1/me/saved/artists/:artistId",
  albums: "PUT /v1/me/saved/albums/:albumId",
  playlists: "PUT /v1/me/saved/playlists/:playlistId",
};

const SAVED_REMOVE_URL: Record<CollectionKind, string> = {
  artists: "DELETE /v1/me/saved/artists/:artistId",
  albums: "DELETE /v1/me/saved/albums/:albumId",
  playlists: "DELETE /v1/me/saved/playlists/:playlistId",
};

const SAVED_PARAM: Record<CollectionKind, string> = {
  artists: "artistId",
  albums: "albumId",
  playlists: "playlistId",
};

function listSavedCollections(type: "artists"): Promise<SavedArtists>;
function listSavedCollections(
  type: "albums" | "playlists",
): Promise<SavedCollections>;
function listSavedCollections(
  type: CollectionKind,
): Promise<SavedArtists | SavedCollections> {
  if (type === "artists") return call("GET /v1/me/saved/artists");
  if (type === "albums") return call("GET /v1/me/saved/albums");
  return call("GET /v1/me/saved/playlists");
}

export const libraryApi = {
  listLikedTracks(limit = 100, cursor?: string): Promise<LikedTracksPage> {
    return call("GET /v1/me/likes", { query: { limit, cursor } });
  },

  async likeTrack(id: string, _track?: ContractTrack): Promise<void> {
    if (isLocalTrackId(id))
      throw new Error(
        createTranslatorSync(getStoredLocale())(
          "library.local_tracks_device_only",
        ),
      );
    const waveBatchId = waveBatchOf(id);
    await call("PUT /v1/me/likes/:trackId", {
      params: { trackId: id },
      ...(waveBatchId ? { body: { waveBatchId } } : {}),
    });
  },

  async unlikeTrack(id: string): Promise<void> {
    await call("DELETE /v1/me/likes/:trackId", { params: { trackId: id } });
  },

  listSavedCollections,

  async saveCollection(type: CollectionKind, id: string): Promise<void> {
    const route = SAVED_URL[type] as "PUT /v1/me/saved/artists/:artistId";
    await call(route, {
      params: { [SAVED_PARAM[type]]: id } as { artistId: string },
    });
  },

  async removeCollection(type: CollectionKind, id: string): Promise<void> {
    const route = SAVED_REMOVE_URL[type] as "DELETE /v1/me/saved/artists/:artistId";
    await call(route, {
      params: { [SAVED_PARAM[type]]: id } as { artistId: string },
    });
  },
};
