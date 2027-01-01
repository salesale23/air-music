import { isYoutubeSignedIn } from "../auth/youtubeAuthSession";
import { browseTvTiles } from "./tvBrowse";
import { lineText, type TvTile } from "./tvTiles";

const LIKED_PLAYLISTS_BROWSE_ID = "FEmusic_liked_playlists";
const PAGE_LIMIT = 20;

const accountPlaylistIds = new Set(["LM"]);
/** LM (liked music), LL (liked videos), WL (watch later), SE, SS: private to the account */
const PERSONAL_SYSTEM_PLAYLIST_ID = /^(?:VL)?(?:LM|LL|WL|SE|SS)$/i;

function withoutVlPrefix(playlistId: string): string {
  return playlistId.startsWith("VL") ? playlistId.slice(2) : playlistId;
}

export function isAccountPlaylistId(playlistId: string): boolean {
  return accountPlaylistIds.has(withoutVlPrefix(playlistId));
}

/** True for account-scoped YouTube system playlists (`LM`, `SE`, `WL`, `LL`, `SS`) that cannot be shared or saved to Air. */
export function isPersonalYoutubeSystemPlaylist(playlistId: string): boolean {
  return PERSONAL_SYSTEM_PLAYLIST_ID.test(playlistId.trim());
}

export interface YoutubeAccountPlaylist {
  id: string;
  title: string;
  subtitle?: string;
  thumbnailUrl?: string;
}

function toPlaylist(tile: TvTile): YoutubeAccountPlaylist {
  const subtitle = lineText(tile, 0);
  const playlist: YoutubeAccountPlaylist = { id: tile.id, title: tile.title };
  if (subtitle) playlist.subtitle = subtitle;
  if (tile.cover) playlist.thumbnailUrl = tile.cover.url;
  return playlist;
}

export async function fetchYoutubeAccountPlaylists(
  signal?: AbortSignal,
): Promise<YoutubeAccountPlaylist[]> {
  if (!isYoutubeSignedIn()) return [];

  const { tiles } = await browseTvTiles(
    LIKED_PLAYLISTS_BROWSE_ID,
    "playlist",
    PAGE_LIMIT,
    signal,
  );
  const playlists = tiles.map(toPlaylist);
  for (const playlist of playlists) accountPlaylistIds.add(playlist.id);
  return playlists;
}
