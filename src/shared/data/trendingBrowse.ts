import { postInnertube } from "@/shared/youtube";
import { asArray, asRecord } from "@/shared/utils/json";
import { mapInnertubeBrowseTracks, mapInnertubeTrack } from "@air/ytmusic";
import type { TrendingAlbum } from "@/shared/data/trending";
import type { Track } from "@/shared/types";
import { formatArtists } from "@/shared/api/track";

const CHARTS_BROWSE_ID = "FEmusic_charts";
const MAX_SHELF_IDS = 8;
const MAX_SHELF_DEPTH = 14;
const MAX_ALBUM_DEPTH = 8;
const MAX_CHART_ALBUMS = 12;

/** the innertube track mapped by @air/ytmusic -> the app's queue-ready track */
function toClientTrack(t: ReturnType<typeof mapInnertubeTrack>): Track | null {
  if (!t) return null;
  const track: Track = {
    id: t.id,
    title: t.title,
    artists: formatArtists(t.artists as never),
    artistList: t.artists.map((a) => ({ id: a.id ?? undefined, name: a.name })),
    coverUrl: t.cover?.url ?? "",
    durationMs: t.durationMs ?? 0,
    playCount: 0,
    sources: ["YT"],
  };
  if (t.plays !== undefined) track.plays = t.plays;
  if (t.album) track.album = t.album;
  return track;
}

/** the browse id a two-row item points at, or an empty string */
function browseIdOf(item: unknown): string {
  const nav = asRecord(asRecord(item)?.["navigationEndpoint"]);
  const endpoint = asRecord(nav ? nav["browseEndpoint"] : undefined);
  const browseId = endpoint?.["browseId"];
  return typeof browseId === "string" ? browseId : "";
}

function chartShelfIds(res: unknown): string[] {
  const ids: string[] = [];
  const visit = (node: unknown, depth: number): void => {
    if (depth > MAX_SHELF_DEPTH || ids.length >= MAX_SHELF_IDS) return;
    if (Array.isArray(node)) {
      for (const child of node) visit(child, depth + 1);
      return;
    }
    const rec = asRecord(node);
    if (!rec) return;
    const item = asRecord(rec["musicTwoRowItemRenderer"]);
    if (item) {
      const browseId = browseIdOf(item);
      if (browseId.startsWith("VL")) ids.push(browseId);
    }
    for (const child of Object.values(rec)) visit(child, depth + 1);
  };
  visit(res, 0);
  return [...new Set(ids)];
}

function mapJsonTracks(raw: unknown, limit: number): Track[] {
  const entries = mapInnertubeBrowseTracks(raw as never);
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const [index, entry] of entries.entries()) {
    const mapped = toClientTrack(entry);
    if (!mapped || !mapped.id || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    const plays = mapped.plays ?? Math.max(0, entries.length - index);
    out.push({ ...mapped, plays });
    if (out.length >= limit) break;
  }
  return out;
}

/** asks for each chart shelf playlist until one of them answers with songs */
async function tracksFromShelves(
  shelfIds: string[],
  signal: AbortSignal | undefined,
  limit: number,
): Promise<Track[]> {
  for (const shelfId of shelfIds) {
    const res: unknown = await postInnertube(
      "browse",
      { browseId: shelfId },
      { signal },
    );
    const out = mapJsonTracks(res, limit);
    if (out.length > 0) return out;
  }
  return [];
}

async function chartTracks(
  res: unknown,
  signal: AbortSignal | undefined,
  limit: number,
): Promise<Track[]> {
  const direct = mapJsonTracks(res, limit);
  if (direct.length > 0) return direct;
  return tracksFromShelves(chartShelfIds(res), signal, limit);
}

export async function fetchYouTubeMusicCharts(
  signal?: AbortSignal,
): Promise<Track[]> {
  try {
    const res: unknown = await postInnertube(
      "browse",
      { browseId: CHARTS_BROWSE_ID },
      { signal },
    );
    return await chartTracks(res, signal, 30);
  } catch {
    return [];
  }
}

export async function loadTrendingTracks(
  signal?: AbortSignal,
): Promise<Track[]> {
  return fetchYouTubeMusicCharts(signal);
}

export const GLOBAL_CHARTS_COUNTRY = "ZZ";

/** a two-letter chart country code, or worldwide ("ZZ") when the value is not usable */
export function normalizeChartCountry(country: string | null | undefined): string {
  const code = (country ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : GLOBAL_CHARTS_COUNTRY;
}

async function requestChart(
  selectedCountry: string | null,
  signal: AbortSignal | undefined,
  limit: number,
): Promise<Track[]> {
  const chartsRes: unknown = await postInnertube(
    "browse",
    selectedCountry
      ? {
          browseId: CHARTS_BROWSE_ID,
          formData: { selectedValues: [selectedCountry] },
        }
      : { browseId: CHARTS_BROWSE_ID },
    { signal },
  );
  const direct = mapJsonTracks(chartsRes, limit);
  if (direct.length > 0) return direct;
  return await tracksFromShelves(chartShelfIds(chartsRes), signal, limit);
}

/**
 * Chart tracks for a country code (ISO 3166-1 alpha-2, or "ZZ" for
 * worldwide). A country without a chart falls back to worldwide and then to
 * the default chart page, and an empty or failed result is just [].
 */
export async function fetchChartTracks(
  country: string | null | undefined,
  signal?: AbortSignal,
  limit = 30,
): Promise<Track[]> {
  const code = normalizeChartCountry(country);
  const attempts =
    code === GLOBAL_CHARTS_COUNTRY
      ? [GLOBAL_CHARTS_COUNTRY, null]
      : [code, GLOBAL_CHARTS_COUNTRY, null];
  for (const selected of attempts) {
    try {
      const tracks = await requestChart(selected, signal, limit);
      if (tracks.length > 0) return tracks;
    } catch {
      // try the next fallback
    }
  }
  return [];
}

export async function fetchGlobalChartTracks(
  signal?: AbortSignal,
  limit = 30,
): Promise<Track[]> {
  return fetchChartTracks(GLOBAL_CHARTS_COUNTRY, signal, limit);
}

/** the text of a title/subtitle run, or an empty string */
function runText(run: unknown): string {
  const text = asRecord(run)?.["text"];
  return typeof text === "string" ? text : "";
}

/** the album a chart two-row item stands for, if the item is an album, single or EP */
function chartAlbumFrom(item: unknown): TrendingAlbum | null {
  const entry = asRecord(item);
  if (!entry) return null;
  const titleRec = asRecord(entry["title"]);
  const titleRuns = asArray(titleRec ? titleRec["runs"] : undefined);
  const title = runText(titleRuns[0]);
  const browseId = browseIdOf(entry);
  const thumbRenderer = asRecord(entry["thumbnailRenderer"]);
  const thumb = asRecord(
    thumbRenderer ? thumbRenderer["musicThumbnailRenderer"] : undefined,
  );
  const thumbs = asArray(thumb ? thumb["thumbnails"] : undefined);
  const lastThumb =
    thumbs.length > 0 ? asRecord(thumbs[thumbs.length - 1]) : undefined;
  const coverValue = lastThumb?.["url"];
  const coverUrl = typeof coverValue === "string" ? coverValue : "";
  const subRec = asRecord(entry["subtitle"]);
  const subRuns = asArray(subRec ? subRec["runs"] : undefined);
  const parts = subRuns.map(runText).filter(Boolean);
  const kind = parts[0]?.toLowerCase() ?? "";
  const isAlbum =
    kind.includes("album") || kind.includes("single") || kind.includes("ep");
  if (!browseId || !title || !isAlbum) return null;
  const artist =
    parts.slice(1).join(" ").replace(/^•\s*/, "").split("•")[0]?.trim() ?? "";
  return {
    id: browseId,
    title,
    artist,
    coverUrl,
    totalTracks: 0,
  };
}

export async function fetchChartAlbums(
  signal?: AbortSignal,
): Promise<TrendingAlbum[]> {
  try {
    const res: unknown = await postInnertube(
      "browse",
      { browseId: CHARTS_BROWSE_ID },
      { signal: signal },
    );
    const albums: TrendingAlbum[] = [];
    const visit = (node: unknown, depth: number): void => {
      if (depth > MAX_ALBUM_DEPTH || albums.length >= MAX_CHART_ALBUMS) return;
      const rec = asRecord(node);
      if (!rec) return;
      const item = asRecord(rec["musicTwoRowItemRenderer"]);
      if (item) {
        const album = chartAlbumFrom(item);
        if (album) {
          albums.push(album);
          return;
        }
      }
      for (const child of Object.values(rec)) visit(child, depth + 1);
    };
    visit(res, 0);
    return albums;
  } catch {
    return [];
  }
}

export function loadTrendingAlbums(): TrendingAlbum[] {
  return [];
}
