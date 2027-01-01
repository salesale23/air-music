import type { SearchResult } from "../types";
import { asArray, asRecord, type JsonRecord } from "@air/shared/json";
import { getPageType, getRuns, getText, runsToAlbum, runsToArtists, yearFromRuns } from "./text";
import { isPlayCountText, playsFromRuns } from "./plays";
import { coverFromThumbnail } from "./thumbnail";
import { durationFromRuns, hasExplicitBadge, parseDurationMs } from "./track";

function endpointOfKind(
  card: JsonRecord,
  titleRun: JsonRecord | undefined,
  kind: string,
  idKey: string,
): JsonRecord | undefined {
  const candidates: unknown[] = [card.onTap, titleRun?.navigationEndpoint, card.navigationEndpoint];
  const overlay = asRecord(
    asRecord(asRecord(card.thumbnailOverlay)?.musicItemThumbnailOverlayRenderer)?.content,
  );
  candidates.push(asRecord(overlay?.musicPlayButtonRenderer)?.playNavigationEndpoint);
  for (const button of asArray(card.buttons)) {
    const renderer = asRecord(asRecord(button)?.buttonRenderer);
    candidates.push(renderer?.command, renderer?.navigationEndpoint);
  }
  for (const candidate of candidates) {
    const endpoint = asRecord(asRecord(candidate)?.[kind]);
    if (typeof endpoint?.[idKey] === "string") return endpoint;
  }
  return undefined;
}

const SUBTITLE_NON_ARTISTS = new Set(["video", "song", "episode"]);

function subtitleArtistFallback(runs: JsonRecord[]): { id: string | null; name: string }[] {
  for (const run of runs) {
    const text = typeof run.text === "string" ? run.text.trim() : "";
    if (!text || text === "\u2022") continue;
    if (SUBTITLE_NON_ARTISTS.has(text.toLowerCase())) continue;
    if (isPlayCountText(text) || /monthly/i.test(text)) continue;
    if (parseDurationMs(text) !== undefined) continue;
    return [{ id: null, name: text }];
  }
  return [];
}

export function mapCardShelf(raw: unknown): SearchResult | null {
  const record = asRecord(raw);
  const card =
    asRecord(record?.musicCardShelfRenderer) ??
    (record?.title && (record.onTap || record.buttons) ? record : undefined);
  if (!card) return null;

  const titleRun = getRuns(card.title)[0];
  const title = getText(card.title);
  if (!title) return null;

  const browse = endpointOfKind(card, titleRun, "browseEndpoint", "browseId");
  const watch = endpointOfKind(card, titleRun, "watchEndpoint", "videoId");
  const pageType = getPageType(browse);
  const browseId = typeof browse?.browseId === "string" ? browse.browseId : undefined;
  const subtitleRuns = getRuns(card.subtitle);
  const cover = coverFromThumbnail(card.thumbnail, { isArtist: pageType === "MUSIC_PAGE_TYPE_ARTIST" });
  const coverPart = cover ? { cover } : {};

  if (pageType === "MUSIC_PAGE_TYPE_ARTIST" && browseId) {
    return { type: "artist", id: browseId, name: title, ...coverPart };
  }
  if (pageType === "MUSIC_PAGE_TYPE_ALBUM" && browseId) {
    return {
      type: "album",
      id: browseId,
      title,
      artists: runsToArtists(subtitleRuns, (type) => type === "MUSIC_PAGE_TYPE_ARTIST"),
      year: yearFromRuns(card.subtitle),
      ...coverPart,
    };
  }
  if (pageType === "MUSIC_PAGE_TYPE_PLAYLIST" && browseId) {
    const author = subtitleRuns
      .map((run) => (typeof run.text === "string" ? run.text.trim() : ""))
      .find(Boolean);
    return { type: "playlist", id: browseId, title, author, ...coverPart };
  }
  if (typeof watch?.videoId === "string") {
    const linked = runsToArtists(subtitleRuns);
    const artists = linked.length > 0 ? linked : subtitleArtistFallback(subtitleRuns);
    const plays = playsFromRuns(subtitleRuns);
    return {
      type: "track",
      id: watch.videoId,
      title,
      artists: artists.length > 0 ? artists : [{ id: "", name: "Unknown" }],
      album: runsToAlbum(subtitleRuns),
      durationMs: durationFromRuns(subtitleRuns),
      ...coverPart,
      explicit: hasExplicitBadge(card),
      ...(plays !== undefined ? { plays } : {}),
    };
  }
  return null;
}