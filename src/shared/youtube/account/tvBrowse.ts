import { postInnertube } from "../innertube/innertubeClient";
import { TV_ACCOUNT_PROFILE } from "../innertube/playbackProfiles";
import { extractInnertubeContinuationToken } from "@air/ytmusic";
import { log } from "@/shared/utils/logger";
import { parseTvTiles, type TvTile, type TvTileKind } from "./tvTiles";

export interface TvBrowsePage {
  firstPage: unknown;
  tiles: TvTile[];
}

function fetchBrowsePage(
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<unknown> {
  return postInnertube("browse", body, {
    profile: TV_ACCOUNT_PROFILE,
    signal,
  });
}

export async function browseTvTiles(
  browseId: string,
  kind: TvTileKind,
  maxPages: number,
  signal?: AbortSignal,
): Promise<TvBrowsePage> {
  const firstPage = await fetchBrowsePage({ browseId }, signal);
  const seen = new Map<string, TvTile>();
  let page: unknown = firstPage;

  for (let pageNumber = 1; ; pageNumber += 1) {
    const sizeBefore = seen.size;
    for (const tile of parseTvTiles(page, kind)) {
      if (!seen.has(tile.id)) seen.set(tile.id, tile);
    }

    const continuation = extractInnertubeContinuationToken(page);
    const stalled = pageNumber > 1 && seen.size === sizeBefore;
    if (!continuation || stalled) break;

    if (pageNumber >= maxPages) {
      log(
        "yellow",
        "youtube",
        `tv browse ${browseId} stopped at ${maxPages} pages with ${seen.size} items`,
      );
      break;
    }
    page = await fetchBrowsePage({ continuation }, signal);
  }

  return { firstPage, tiles: [...seen.values()] };
}
