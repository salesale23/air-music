import type { AlbumDetails, CatalogPlaylistDetails } from "../types";
import { InnertubeError, type InnertubeRequest } from "../client";
import { mapInnertubeAlbumDetails, mapInnertubePlaylistDetails } from "../mappers/collection";

const ALBUM_PLAYLIST_PREFIX = "OLAK5uy_";
const ALBUM_BROWSE_TOKEN = /MPREb_[\w-]+/;

export type AccountPlaylistReader = (
  playlistId: string,
  signal?: AbortSignal,
) => Promise<CatalogPlaylistDetails | null>;

function browseOnce(request: InnertubeRequest, browseId: string, signal?: AbortSignal): Promise<unknown> {
  return request("browse", { browseId }, { signal });
}

function missing(entity: string): InnertubeError {
  return new InnertubeError(`${entity} was not found.`, 404);
}

export function isAlbumPlaylistId(id: string): boolean {
  return id.startsWith(ALBUM_PLAYLIST_PREFIX);
}

async function albumBrowseId(request: InnertubeRequest, albumId: string, signal?: AbortSignal): Promise<string> {
  if (!isAlbumPlaylistId(albumId)) return albumId;
  const body = await browseOnce(request, `VL${albumId}`, signal);
  const browseId = JSON.stringify(body).match(ALBUM_BROWSE_TOKEN)?.[0];
  if (!browseId) throw missing("Album");
  return browseId;
}

export async function getAlbum(request: InnertubeRequest, albumId: string, signal?: AbortSignal): Promise<AlbumDetails> {
  const browseId = await albumBrowseId(request, albumId, signal);
  const album = mapInnertubeAlbumDetails(browseId, await browseOnce(request, browseId, signal));
  if (!album) throw missing("Album");
  return album;
}

export async function getPlaylist(
  request: InnertubeRequest,
  playlistId: string,
  signal?: AbortSignal,
  accountPlaylist?: AccountPlaylistReader,
): Promise<CatalogPlaylistDetails> {
  const own = await accountPlaylist?.(playlistId, signal);
  if (own) return own;
  const browseId = /^(VL|MPRE|UC|FE)/.test(playlistId) ? playlistId : `VL${playlistId}`;
  const playlist = mapInnertubePlaylistDetails(playlistId, await browseOnce(request, browseId, signal));
  if (!playlist) throw missing("Playlist");
  return playlist;
}