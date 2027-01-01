import {
  asArray,
  asRecord,
  recordAt,
  stringValue,
  type JsonRecord,
} from "@/shared/utils/json";
import { rethrowIfAborted } from "@/shared/utils/abort";
import { tryFetchJson } from "@/shared/api/tryFetch";
import { getRuns } from "@air/ytmusic";
import { postInnertube } from "../innertube/innertubeClient";

export interface YoutubeVideoMeta {
  title?: string;
  artist?: string;
}

const WATCH_URL = "https://www.youtube.com/watch";
const OEMBED_URL = "https://www.youtube.com/oembed";

async function fetchOembed(
  videoId: string,
  signal?: AbortSignal,
): Promise<YoutubeVideoMeta> {
  const watch = `${WATCH_URL}?v=${encodeURIComponent(videoId)}`;
  const data = asRecord(
    await tryFetchJson(`${OEMBED_URL}?url=${watch}&format=json`, { signal }),
  );
  return {
    title: stringValue(data?.title) || undefined,
    artist: stringValue(data?.author_name) || undefined,
  };
}

/** the first entry of the watch-next queue: what YouTube Music shows for this video */
function firstWatchNextItem(body: unknown): JsonRecord | undefined {
  const renderer = recordAt(
    body,
    "contents",
    "singleColumnMusicWatchNextResultsRenderer",
    "tabbedRenderer",
    "watchNextTabbedResultsRenderer",
  );
  const tabs = asArray(renderer?.tabs);
  const queue = recordAt(
    tabs[0],
    "tabRenderer",
    "content",
    "musicQueueRenderer",
    "content",
    "playlistPanelRenderer",
  );
  const items = asArray(queue?.contents);
  return recordAt(items[0], "playlistPanelVideoRenderer");
}

async function fetchWatchNext(
  videoId: string,
  signal?: AbortSignal,
): Promise<YoutubeVideoMeta> {
  try {
    const body = await postInnertube("next", { videoId }, { signal });
    const item = firstWatchNextItem(body);
    return {
      title: stringValue(getRuns(item?.title)[0]?.text) || undefined,
      artist: stringValue(getRuns(item?.longBylineText)[0]?.text) || undefined,
    };
  } catch {
    rethrowIfAborted(signal);
    return {};
  }
}

export async function fetchYoutubeVideoMeta(
  videoId: string,
  signal?: AbortSignal,
): Promise<YoutubeVideoMeta> {
  const oembed = await fetchOembed(videoId, signal);
  const next = await fetchWatchNext(videoId, signal);
  return {
    title: next.title ?? oembed.title,
    artist: next.artist ?? oembed.artist,
  };
}
