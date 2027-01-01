import type { Track, TrackArtist } from "../types";
import { asArray, asRecord, type JsonRecord } from "@air/shared/json";
import { getRuns, getText, runsToAlbum, runsToArtists } from "./text";
import { isPlayCountText, playsFromRuns } from "./plays";
import { coverFromThumbnail, videoThumbnailCover } from "./thumbnail";

export function hasExplicitBadge(value: unknown): boolean {
  if (Array.isArray(value)) {
    for (const item of value) if (hasExplicitBadge(item)) return true;
    return false;
  }
  const record = asRecord(value);
  if (!record) return false;
  if (asRecord(asRecord(record.musicInlineBadgeRenderer)?.icon)?.iconType === "MUSIC_EXPLICIT_BADGE") {
    return true;
  }
  for (const child of Object.values(record)) if (hasExplicitBadge(child)) return true;
  return false;
}

export function parseDurationMs(value: string): number | undefined {
  const parts = value.trim().split(":");
  if (parts.length < 2 || parts.length > 3) return undefined;
  for (const part of parts) if (!/^\d{1,3}$/.test(part)) return undefined;
  const numbers = parts.map(Number);
  const seconds = numbers[numbers.length - 1]!;
  const minutes = numbers[numbers.length - 2]!;
  const hours = parts.length === 3 ? numbers[0]! : 0;
  if (seconds > 59 || (parts.length === 3 && minutes > 59)) return undefined;
  const totalSeconds = hours * 3600 + minutes * 60 + seconds;
  return totalSeconds > 0 ? totalSeconds * 1000 : undefined;
}

export function durationFromRuns(runs: JsonRecord[]): number {
  for (const run of runs) {
    if (typeof run.text !== "string") continue;
    const parsed = parseDurationMs(run.text);
    if (parsed !== undefined) return parsed;
  }
  return 0;
}

const TITLE_RENDERER = "musicResponsiveListItemFlexColumnRenderer";
const FIXED_RENDERER = "musicResponsiveListItemFixedColumnRenderer";

function columnTextRecord(renderer: JsonRecord, key: string, rendererKey: string, index: number): JsonRecord | undefined {
  const column = asRecord(asArray(renderer[key])[index]);
  return asRecord(asRecord(column?.[rendererKey])?.text);
}

function flexColumnRuns(renderer: JsonRecord): JsonRecord[] {
  const runs: JsonRecord[] = [];
  asArray(renderer.flexColumns).forEach((_, index) => {
    runs.push(...getRuns(columnTextRecord(renderer, "flexColumns", TITLE_RENDERER, index)));
  });
  return runs;
}

function fixedColumnRuns(renderer: JsonRecord): JsonRecord[] {
  const runs: JsonRecord[] = [];
  asArray(renderer.fixedColumns).forEach((_, index) => {
    runs.push(...getRuns(columnTextRecord(renderer, "fixedColumns", FIXED_RENDERER, index)));
  });
  return runs;
}

function watchIdIn(value: unknown): string | undefined {
  const videoId = asRecord(asRecord(value)?.watchEndpoint)?.videoId;
  return typeof videoId === "string" ? videoId : undefined;
}

function resolveTrackId(renderer: JsonRecord, titleRun: JsonRecord | undefined): string | undefined {
  const playlistId = asRecord(renderer.playlistItemData)?.videoId;
  if (typeof playlistId === "string") return playlistId;
  const overlay = asRecord(
    asRecord(asRecord(renderer.overlay)?.musicItemThumbnailOverlayRenderer)?.content,
  );
  const playButton = asRecord(overlay?.musicPlayButtonRenderer);
  return (
    watchIdIn(titleRun?.navigationEndpoint) ??
    watchIdIn(playButton?.playNavigationEndpoint) ??
    watchIdIn(renderer.onTap) ??
    watchIdIn(renderer.navigationEndpoint)
  );
}

const NON_ARTIST_LABELS = new Set([
  "song", "video", "episode", "podcast", "single", "ep", "album", "playlist", "artist", "profile",
]);

const ARTIST_JOINER = /^\s*(?:,|&|and|x|feat\.?|ft\.?)\s*$/i;
const UNKNOWN_ARTIST: TrackArtist = { id: null, name: "Unknown Artist" };

function splitByBullet(runs: JsonRecord[]): JsonRecord[][] {
  const segments: JsonRecord[][] = [[]];
  for (const run of runs) {
    const text = typeof run.text === "string" ? run.text : "";
    if (text.trim() === "\u2022") segments.push([]);
    else segments[segments.length - 1]!.push(run);
  }
  return segments.filter((segment) =>
    segment.some((run) => typeof run.text === "string" && run.text.trim()),
  );
}

function segmentJoinedText(segment: JsonRecord[]): string {
  return segment.map((run) => (typeof run.text === "string" ? run.text : "")).join("").trim();
}

export function fallbackArtistsFromRuns(runs: JsonRecord[]): TrackArtist[] {
  const segments = splitByBullet(runs);
  if (segments.length > 1 && NON_ARTIST_LABELS.has(segmentJoinedText(segments[0]!).toLowerCase())) {
    segments.shift();
  }
  const segment = segments[0];
  if (!segment) return [{ ...UNKNOWN_ARTIST }];
  const joined = segmentJoinedText(segment);
  if (parseDurationMs(joined) !== undefined || isPlayCountText(joined)) {
    return [{ ...UNKNOWN_ARTIST }];
  }
  const artists: TrackArtist[] = [];
  for (const run of segment) {
    const text = typeof run.text === "string" ? run.text.trim() : "";
    if (!text || ARTIST_JOINER.test(text)) continue;
    const linked = runsToArtists([run]);
    if (linked.length > 0) {
      artists.push(...linked);
      continue;
    }
    for (const name of text.split(/\s*(?:,|\s&\s)\s*/)) {
      const trimmed = name.trim();
      if (trimmed) artists.push({ id: null, name: trimmed });
    }
  }
  return artists.length > 0 ? artists : [{ ...UNKNOWN_ARTIST }];
}

function artistsFromSecondColumn(renderer: JsonRecord): TrackArtist[] {
  return fallbackArtistsFromRuns(getRuns(columnTextRecord(renderer, "flexColumns", TITLE_RENDERER, 1)));
}

export function mapInnertubeTrack(raw: unknown, fallbackArtists: TrackArtist[] = []): Track | null {
  const item = asRecord(raw);
  const renderer = asRecord(item?.musicResponsiveListItemRenderer) ?? item;
  if (!renderer) return null;

  const titleRecord = columnTextRecord(renderer, "flexColumns", TITLE_RENDERER, 0);
  const title = getText(titleRecord) ?? getText(renderer.title);
  const id = resolveTrackId(renderer, getRuns(titleRecord)[0]);
  if (!id || !title) return null;

  const metadataRuns = flexColumnRuns(renderer);
  const linkedArtists = runsToArtists(metadataRuns);
  const artists =
    linkedArtists.length > 0
      ? linkedArtists
      : fallbackArtists.length > 0
        ? fallbackArtists
        : artistsFromSecondColumn(renderer);
  const plays = playsFromRuns(metadataRuns);

  return {
    id,
    title,
    artists,
    album: runsToAlbum(metadataRuns),
    durationMs: durationFromRuns([...metadataRuns, ...fixedColumnRuns(renderer)]),
    cover: coverFromThumbnail(renderer.thumbnail) ?? videoThumbnailCover(id),
    explicit: hasExplicitBadge(renderer),
    ...(plays !== undefined ? { plays } : {}),
  };
}