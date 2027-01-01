import {
  extractInnertubeContinuationToken,
  fetchInnertubeContinuation,
} from "@air/ytmusic";
import { postInnertube } from "../innertube/innertubeClient";
import {
  parseYoutubePlaylistHeader,
  type YoutubePlaylistHeader,
} from "./youtubeHeader";
import {
  parseInnertubeTracks,
  type YoutubePlaylistTrack,
} from "./youtubePlaylistTracks";

const MAX_CONTINUATION_PAGES = 50;

export interface YoutubePlaylist extends YoutubePlaylistHeader {
  tracks: YoutubePlaylistTrack[];
}

async function collectContinuations(
  initialBody: unknown,
  seenIds: Set<string>,
  tracks: YoutubePlaylistTrack[],
  signal?: AbortSignal,
): Promise<void> {
  let token = extractInnertubeContinuationToken(initialBody);

  for (let page = 0; token && page < MAX_CONTINUATION_PAGES; page += 1) {
    const body = await fetchInnertubeContinuation(
      (_endpoint, request, options) =>
        postInnertube("browse", request, options),
      token,
      signal,
    );
    if (!body) return;

    const before = tracks.length;
    parseInnertubeTracks(body, seenIds, tracks);
    const next = extractInnertubeContinuationToken(body);
    const grew = tracks.length > before;
    if (!next || next === token || !grew) return;
    token = next;
  }
}

export async function fetchYoutubePlaylist(
  playlistId: string,
  signal?: AbortSignal,
): Promise<YoutubePlaylist> {
  const body = await postInnertube(
    "browse",
    { browseId: playlistId },
    { signal },
  );
  const header = parseYoutubePlaylistHeader(body);
  const tracks: YoutubePlaylistTrack[] = [];
  const seenIds = new Set<string>();
  parseInnertubeTracks(body, seenIds, tracks);
  await collectContinuations(body, seenIds, tracks, signal);
  return { ...header, tracks };
}
