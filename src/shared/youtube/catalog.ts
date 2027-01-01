import {
  createYouTubeMusic,
  searchCatalog as searchWith,
  searchRaw as searchRawWith,
  type InnertubeRequest,
  type InnertubeSearchFilter,
  type SearchResult,
  type SearchType,
} from "@air/ytmusic";
import { fetchYoutubeAccountPlaylist } from "./account/accountPlaylistDetails";
import { isAccountPlaylistId } from "./account/accountPlaylists";
import { isYoutubeSignedIn } from "./auth/youtubeAuthSession";
import {
  postInnertube,
  type InnertubeEndpoint,
} from "./innertube/innertubeClient";

const request: InnertubeRequest = (endpoint, body, options) =>
  postInnertube(endpoint as InnertubeEndpoint, body, options);

/** account playlists open only while signed in, and only for ids the account owns */
function loadAccountPlaylist(playlistId: string, signal?: AbortSignal) {
  if (!isYoutubeSignedIn() || !isAccountPlaylistId(playlistId)) {
    return Promise.resolve(null);
  }
  return fetchYoutubeAccountPlaylist(playlistId, signal);
}

export const innertubeCatalog = createYouTubeMusic({
  request,
  accountPlaylist: loadAccountPlaylist,
});

export function searchRaw(
  query: string,
  filter?: InnertubeSearchFilter,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  return searchRawWith(request, query, filter, signal);
}

export function searchCatalog(
  query: string,
  type: SearchType = "all",
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  return searchWith(request, query, type, signal);
}
