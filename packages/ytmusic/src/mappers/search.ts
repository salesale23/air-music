import type { SearchResult, TrackArtist } from "../types";
import { asArray, asRecord, type JsonRecord } from "@air/shared/json";
import { getBrowseEndpoint, getPageType, getRuns, getText, runsToArtists } from "./text";
import { mapCardShelf } from "./card";
import { coverFromThumbnail } from "./thumbnail";
import { mapInnertubeTrack } from "./track";

interface BrowseRow {
  renderer: JsonRecord;
  browseId: string;
  pageType: string | undefined;
  title: string;
  metadataRuns: JsonRecord[];
}

function readBrowseRow(raw: unknown): BrowseRow | null {
  const renderer = asRecord(asRecord(raw)?.musicResponsiveListItemRenderer);
  if (!renderer) return null;
  const endpoint = getBrowseEndpoint(renderer);
  const columnAt = (index: number) =>
    asRecord(
      asRecord(asArray(renderer.flexColumns)[index])?.musicResponsiveListItemFlexColumnRenderer,
    )?.text;
  const title = getText(columnAt(0));
  if (typeof endpoint?.browseId !== "string" || !title) return null;
  return { renderer, browseId: endpoint.browseId, pageType: getPageType(endpoint), title, metadataRuns: getRuns(columnAt(1)) };
}

function yearInMetadata(metadataRuns: JsonRecord[]): number | undefined {
  for (const run of metadataRuns) {
    if (typeof run.text === "string" && /^\d{4}$/.test(run.text)) return Number(run.text);
  }
  return undefined;
}

function firstAuthorText(metadataRuns: JsonRecord[]): string | undefined {
  for (const run of metadataRuns) {
    if (typeof run.text !== "string") continue;
    const trimmed = run.text.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

function mapBrowseRow(row: BrowseRow): SearchResult | null {
  if (row.pageType === "MUSIC_PAGE_TYPE_ARTIST") {
    const cover = coverFromThumbnail(row.renderer.thumbnail, { isArtist: true });
    return { type: "artist", id: row.browseId, name: row.title, ...(cover ? { cover } : {}) };
  }
  const cover = coverFromThumbnail(row.renderer.thumbnail);
  const coverPart = cover ? { cover } : {};
  if (row.pageType === "MUSIC_PAGE_TYPE_ALBUM") {
    return {
      type: "album",
      id: row.browseId,
      title: row.title,
      artists: runsToArtists(row.metadataRuns, (type) => type === "MUSIC_PAGE_TYPE_ARTIST"),
      year: yearInMetadata(row.metadataRuns),
      ...coverPart,
    };
  }
  if (row.pageType === "MUSIC_PAGE_TYPE_PLAYLIST") {
    return {
      type: "playlist",
      id: row.browseId,
      title: row.title,
      author: firstAuthorText(row.metadataRuns),
      ...coverPart,
    };
  }
  return null;
}

export function mapInnertubeSearchResult(raw: unknown, fallbackArtists: TrackArtist[] = []): SearchResult | null {
  const card = mapCardShelf(raw);
  if (card) return card;
  const track = mapInnertubeTrack(raw, fallbackArtists);
  if (track) return { type: "track", ...track };
  const row = readBrowseRow(raw);
  return row ? mapBrowseRow(row) : null;
}

interface SearchEntry {
  item: unknown;
  fallbackArtists: TrackArtist[];
}

function artistsOfCard(card: SearchResult | null): TrackArtist[] {
  if (!card) return [];
  if (card.type === "artist") return [{ id: card.id, name: card.name }];
  if (card.type === "track" || card.type === "album") {
    return card.artists.filter((artist) => artist.id !== "unknown");
  }
  return [];
}

function searchEntries(response: unknown): SearchEntry[] {
  const tabs = asArray(
    asRecord(asRecord(asRecord(response)?.contents)?.tabbedSearchResultsRenderer)?.tabs,
  );
  const tabContent = asRecord(asRecord(asRecord(tabs[0])?.tabRenderer)?.content);
  const sections = asRecord(tabContent?.sectionListRenderer)?.contents;
  if (!Array.isArray(sections)) return [];
  const entries: SearchEntry[] = [];
  for (const section of sections) {
    const record = asRecord(section);
    const cardShelf = asRecord(record?.musicCardShelfRenderer);
    if (cardShelf) {
      const fallbackArtists = artistsOfCard(mapCardShelf({ musicCardShelfRenderer: cardShelf }));
      entries.push({ item: cardShelf, fallbackArtists: [] });
      for (const item of asArray(cardShelf.contents)) entries.push({ item, fallbackArtists });
      continue;
    }
    const shelf = asRecord(record?.musicShelfRenderer);
    if (Array.isArray(shelf?.contents)) {
      for (const item of shelf.contents) entries.push({ item, fallbackArtists: [] });
      continue;
    }
    for (const item of asArray(asRecord(record?.itemSectionRenderer)?.contents)) {
      entries.push({ item, fallbackArtists: [] });
    }
  }
  return entries;
}

export function getSearchItems(response: unknown): unknown[] {
  return searchEntries(response).map((entry) => entry.item);
}

export function mapSearchResponse(response: unknown): SearchResult[] {
  const results: SearchResult[] = [];
  const seen = new Set<string>();
  for (const { item, fallbackArtists } of searchEntries(response)) {
    const mapped = mapInnertubeSearchResult(item, fallbackArtists);
    if (!mapped) continue;
    const key = `${mapped.type}:${mapped.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(mapped);
  }
  return results;
}