import type { CatalogPlaylistDetails } from "@/shared/contracts";
import { findFirst } from "@/shared/utils/json";
import { getText, parseDurationMs, videoThumbnailCover } from "@air/ytmusic";
import { browseTvTiles } from "./tvBrowse";
import { parsePlaylistAuthor } from "./playlistAuthor";
import { lineBrowseId, lineText, type TvTile } from "./tvTiles";

const PAGE_LIMIT = 500;
const TOPIC_SUFFIX = / - Topic$/;

function toTrack(tile: TvTile): CatalogPlaylistDetails["tracks"][number] {
  const credit = lineText(tile, 0);
  const artistName = credit?.replace(TOPIC_SUFFIX, "");
  const durationMs = tile.overlayText
    ? parseDurationMs(tile.overlayText)
    : undefined;
  return {
    id: tile.id,
    title: tile.title,
    artists: artistName
      ? [{ id: lineBrowseId(tile, 0) ?? null, name: artistName }]
      : [],
    durationMs: durationMs ?? null,
    cover: tile.cover ?? videoThumbnailCover(tile.id),
  };
}

function browseIdFor(playlistId: string): string {
  return playlistId.startsWith("VL") ? playlistId : `VL${playlistId}`;
}

export async function fetchYoutubeAccountPlaylist(
  playlistId: string,
  signal?: AbortSignal,
): Promise<CatalogPlaylistDetails | null> {
  const { firstPage, tiles } = await browseTvTiles(
    browseIdFor(playlistId),
    "video",
    PAGE_LIMIT,
    signal,
  );

  const entity = findFirst(firstPage, "entityMetadataRenderer");
  const title = getText(entity?.title);
  if (!title) return null;

  const tracks = tiles.map(toTrack);
  const author = parsePlaylistAuthor(entity);
  const details: CatalogPlaylistDetails = {
    type: "playlist",
    id: playlistId,
    title,
    trackCount: tracks.length,
    tracks,
  };
  if (author) details.author = author;
  if (tracks[0]?.cover) details.cover = tracks[0].cover;
  return details;
}
