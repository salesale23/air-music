import type { ClientImportedPlaylist } from "./importTypes";

// Cover size placeholder and regexes for protocol, width and height tokens.
const COVER_SIZE_TOKEN = "400";
const HTTP_PREFIX = /^https?:\/\//i;
const WIDTH_TOKEN = /\{w\}/gi;
const HEIGHT_TOKEN = /\{h\}/gi;

/** Source cover wins; otherwise the first usable track cover. */
export function resolveImportedPlaylistCover(
  playlist: Pick<ClientImportedPlaylist, "coverUrl" | "tracks">,
): string | undefined {
  if (playlist.coverUrl) return playlist.coverUrl;
  const trackWithCover = playlist.tracks.find((track) => track.coverUrl);
  return trackWithCover?.coverUrl;
}

export function normalizeImportedCoverUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const url = value.trim();
  if (!HTTP_PREFIX.test(url)) return undefined;
  return url
    .replace(WIDTH_TOKEN, COVER_SIZE_TOKEN)
    .replace(HEIGHT_TOKEN, COVER_SIZE_TOKEN);
}

export function withImportedPlaylistCover<T extends ClientImportedPlaylist>(
  playlist: T,
): T {
  const coverUrl = resolveImportedPlaylistCover(playlist);
  if (!coverUrl) return playlist;
  return { ...playlist, coverUrl };
}
