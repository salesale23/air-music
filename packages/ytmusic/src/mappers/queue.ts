import type { Track, TrackArtist, TrackDetails } from "../types";
import { asArray, asRecord, type JsonRecord } from "@air/shared/json";
import { getRuns, getText, runsToAlbum, runsToArtists } from "./text";
import { isPlayCountText, playsFromRuns } from "./plays";
import { coverFromThumbnail } from "./thumbnail";
import { hasExplicitBadge, parseDurationMs } from "./track";

function panelVideoRenderer(raw: unknown): JsonRecord | undefined {
  return asRecord(asRecord(raw)?.playlistPanelVideoRenderer);
}

function bylineRecord(renderer: JsonRecord): JsonRecord | undefined {
  return (
    asRecord(renderer.longBylineText) ??
    asRecord(renderer.shortBylineText) ??
    asRecord(renderer.bylineText)
  );
}

export function getQueueItems(response: unknown): unknown[] {
  const contents = asRecord(asRecord(response)?.contents);
  const singleColumn = asRecord(contents?.singleColumnMusicWatchNextResultsRenderer);
  const watchNext = asRecord(asRecord(singleColumn?.tabbedRenderer)?.watchNextTabbedResultsRenderer);
  for (const tab of asArray(watchNext?.tabs)) {
    const queue = asRecord(
      asRecord(asRecord(asRecord(tab)?.tabRenderer)?.content)?.musicQueueRenderer,
    );
    const panel = asArray(asRecord(asRecord(queue?.content)?.playlistPanelRenderer)?.contents);
    if (panel.length > 0) return panel;
  }
  const directPanel = asArray(asRecord(singleColumn?.playlistPanelRenderer)?.contents);
  if (directPanel.length > 0) return directPanel;
  const twoColumn = asRecord(contents?.twoColumnWatchNextResults);
  return asArray(asRecord(asRecord(twoColumn?.playlist)?.playlist)?.contents);
}

export function getQueueDataItems(response: unknown): unknown[] {
  const items: unknown[] = [];
  for (const data of asArray(asRecord(response)?.queueDatas)) {
    const content = asRecord(asRecord(data)?.content);
    const wrapped = asRecord(
      asRecord(content?.playlistPanelVideoWrapperRenderer)?.primaryRenderer,
    );
    const item = wrapped ?? content;
    if (item) items.push(item);
  }
  return items;
}

export function getTrackItem(response: unknown, videoId: string): unknown | undefined {
  const items = getQueueItems(response);
  return (
    items.find((item) => panelVideoRenderer(item)?.selected === true) ??
    items.find((item) => panelVideoRenderer(item)?.videoId === videoId)
  );
}

function plainBylineArtist(runs: JsonRecord[], byline: JsonRecord | undefined): TrackArtist {
  for (const run of runs) {
    const text = typeof run.text === "string" ? run.text.trim() : "";
    if (!text || text === "\u2022") continue;
    if (/^\d{4}$/.test(text)) continue;
    if (isPlayCountText(text)) continue;
    return { id: null, name: text };
  }
  return { id: null, name: getText(byline) ?? "Unknown Artist" };
}

function playsPart(runs: JsonRecord[]): { plays?: number } {
  const plays = playsFromRuns(runs);
  return plays !== undefined ? { plays } : {};
}

export function mapInnertubeRadioTrack(raw: unknown): Track | null {
  const renderer = panelVideoRenderer(raw) ?? asRecord(raw);
  if (!renderer) return null;
  const id = renderer.videoId;
  const title = getText(renderer.title);
  if (typeof id !== "string" || !title) return null;

  const byline = bylineRecord(renderer);
  const runs = getRuns(byline);
  let artists: TrackArtist[] = runsToArtists(runs);
  if (artists.length === 0) {
    const bylineText = getText(byline);
    artists = [{
      id: null,
      name: bylineText ? (bylineText.split("\u2022")[0]?.trim() || bylineText) : "Unknown Artist",
    }];
  }
  const durationText = getText(renderer.lengthText) ?? getText(renderer.duration) ?? "";
  return {
    id,
    title,
    artists,
    album: runsToAlbum(runs),
    durationMs: parseDurationMs(durationText) ?? 0,
    cover: coverFromThumbnail(renderer.thumbnail),
    explicit: hasExplicitBadge(renderer),
    ...playsPart(runs),
  };
}

export function mapInnertubeTrackDetails(raw: unknown): TrackDetails | null {
  const renderer = panelVideoRenderer(raw);
  if (!renderer) return null;
  const id = renderer.videoId;
  const title = getText(renderer.title);
  if (typeof id !== "string" || !title) return null;

  const byline = bylineRecord(renderer);
  const runs = getRuns(byline);
  const pageArtists = runsToArtists(runs, (type) => type === "MUSIC_PAGE_TYPE_ARTIST");
  const channelArtists = runsToArtists(runs, (type) => type === "MUSIC_PAGE_TYPE_USER_CHANNEL");
  const artists =
    pageArtists.length > 0 ? pageArtists : channelArtists.length > 0 ? channelArtists : [plainBylineArtist(runs, byline)];
  const releaseDate = runs
    .map((run) => run.text)
    .find((text): text is string => typeof text === "string" && /^\d{4}$/.test(text));

  return {
    id,
    title,
    artists,
    album: runsToAlbum(runs),
    durationMs: parseDurationMs(getText(renderer.lengthText) ?? "") ?? 0,
    cover: coverFromThumbnail(renderer.thumbnail),
    releaseDate,
    explicit: hasExplicitBadge(renderer),
    ...playsPart(runs),
  };
}