import {
  asArray,
  asRecord,
  collectByKey,
  stringValue,
  type JsonRecord,
} from "@/shared/utils/json";
import type { Cover } from "@/shared/contracts";
import { coverFromThumbnail, getRuns, getText } from "@air/ytmusic";

export type TvTileKind = "playlist" | "video";

export interface TvTile {
  kind: TvTileKind;
  id: string;
  title: string;
  lines: JsonRecord[];
  cover?: Cover;
  overlayText?: string;
}

const KIND_BY_CONTENT_TYPE: Record<string, TvTileKind> = {
  TILE_CONTENT_TYPE_PLAYLIST: "playlist",
  TILE_CONTENT_TYPE_VIDEO: "video",
};

/** playlist tiles carry their real id on the browse endpoint, without the VL prefix */
function playlistIdFrom(tile: JsonRecord | undefined): string | undefined {
  const select = asRecord(tile?.onSelectCommand);
  const endpoint = asRecord(select?.browseEndpoint);
  const raw = stringValue(endpoint?.browseId);
  if (!raw) return raw;
  return raw.startsWith("VL") ? raw.slice(2) : raw;
}

function timeOverlayText(header: JsonRecord | undefined): string | undefined {
  const [overlay] = collectByKey(
    header?.thumbnailOverlays,
    "thumbnailOverlayTimeStatusRenderer",
  );
  return getText(asRecord(overlay)?.text);
}

/**
 * The text objects of a list of `lineRenderer.items[]` lines (TV browse tile
 * metadata lines, playlist bylines): one entry per item whose text is an object.
 */
export function lineItemTexts(value: unknown): JsonRecord[] {
  const texts: JsonRecord[] = [];
  for (const line of asArray(value)) {
    const renderer = asRecord(asRecord(line)?.lineRenderer);
    for (const item of asArray(renderer?.items)) {
      const rendererItem = asRecord(asRecord(item)?.lineItemRenderer);
      const text = asRecord(rendererItem?.text);
      if (text) texts.push(text);
    }
  }
  return texts;
}

function longPressSubtitle(tile: JsonRecord | undefined): JsonRecord[] {
  const press = asRecord(tile?.onLongPressCommand);
  const menu = asRecord(press?.showMenuCommand);
  const subtitle = asRecord(menu?.subtitle);
  return subtitle ? [subtitle] : [];
}

function mapTile(raw: unknown): TvTile | null {
  const tile = asRecord(raw);
  const kind = KIND_BY_CONTENT_TYPE[stringValue(tile?.contentType) ?? ""];
  if (!kind) return null;

  const id =
    (kind === "playlist" ? playlistIdFrom(tile) : undefined) ??
    stringValue(tile?.contentId);
  const metadata = asRecord(asRecord(tile?.metadata)?.tileMetadataRenderer);
  const header = asRecord(asRecord(tile?.header)?.tileHeaderRenderer);
  const trackHeader = asRecord(asRecord(tile?.header)?.trackTileHeaderRenderer);
  const title = getText(metadata?.title) ?? getText(trackHeader?.title);
  if (!id || !title) return null;

  const cover = coverFromThumbnail((header ?? trackHeader)?.thumbnail);
  const overlay = timeOverlayText(header) ?? getText(trackHeader?.duration);
  const lines = metadata
    ? lineItemTexts(metadata.lines)
    : longPressSubtitle(tile);
  return {
    kind,
    id,
    title,
    lines,
    ...(cover ? { cover } : {}),
    ...(overlay ? { overlayText: overlay } : {}),
  };
}

export function parseTvTiles(body: unknown, kind: TvTileKind): TvTile[] {
  const tiles: TvTile[] = [];
  for (const raw of collectByKey(body, "tileRenderer")) {
    const tile = mapTile(raw);
    if (tile && tile.kind === kind) tiles.push(tile);
  }
  return tiles;
}

export function lineText(tile: TvTile, index: number): string | undefined {
  return getText(tile.lines[index]);
}

export function lineBrowseId(tile: TvTile, index: number): string | undefined {
  const [run] = getRuns(tile.lines[index]);
  const navigation = asRecord(run?.navigationEndpoint);
  const endpoint = asRecord(navigation?.browseEndpoint);
  return stringValue(endpoint?.browseId);
}
