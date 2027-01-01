import { InnertubeError } from "../innertube/innertubeClient";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { prepareTvDownload, throwIfAborted } from "./tvPrepare";
import { copyChunk, startTvSabr, type TvSabrStream } from "./tvSabr";
import { canFeedMediaSource, createMediaSourceFeed } from "./tvMediaSource";

export interface TvAudioStream {
  blob: Blob;
  mimeType: string;
  codec: "opus" | "aac";
  bitrate: number;
  contentLength: number;
}

export interface TvProgressiveAudioStream {
  url: string;
  mimeType: string;
  codec: "opus" | "aac";
  bitrate: number;
  contentLength: number;
  completed: Promise<Blob>;
  needsFullSource: () => boolean;
  release: () => void;
}

export interface TvAudioOptions {
  signal?: AbortSignal;
}

const DEFAULT_MIME_TYPE = "audio/webm";

function baseMime(mimeType: string): string {
  return mimeType.split(";")[0] ?? DEFAULT_MIME_TYPE;
}

function codecOf(mimeType: string): "opus" | "aac" {
  return mimeType.includes("mp4") ? "aac" : "opus";
}

/** run the handler when the signal aborts; returns the cleanup to call afterwards */
function onAbort(
  signal: AbortSignal | undefined,
  handler: () => void,
): () => void {
  if (!signal) return () => undefined;
  signal.addEventListener("abort", handler, { once: true });
  return () => signal.removeEventListener("abort", handler);
}

async function readFirstChunk(
  sabr: TvSabrStream,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const unlink = onAbort(signal, () => sabr.abort());
  try {
    const { done, value } = await sabr.reader.read();
    throwIfAborted(signal);
    if (done || !value?.byteLength) {
      throw new InnertubeError(
        createTranslatorSync(getStoredLocale())("playback.yt_tv_no_audio"),
        502,
      );
    }
    return copyChunk(value);
  } catch (error) {
    sabr.abort();
    throw error;
  } finally {
    unlink();
  }
}

/** Reads the rest of the SABR stream, handing each copied chunk to the caller. */
async function drainChunks(
  sabr: TvSabrStream,
  onChunk: (chunk: Uint8Array<ArrayBuffer>) => void,
): Promise<void> {
  let part = await sabr.reader.read();
  while (!part.done) {
    onChunk(copyChunk(part.value));
    part = await sabr.reader.read();
  }
}

export async function resolveTvAudioStream(
  videoId: string,
  options: TvAudioOptions = {},
): Promise<TvAudioStream> {
  const { signal } = options;
  const sabr = startTvSabr(await prepareTvDownload(videoId, signal));
  const chunks = [await readFirstChunk(sabr, signal)];
  const unlink = onAbort(signal, () => sabr.abort());
  try {
    await drainChunks(sabr, (chunk) => chunks.push(chunk));
    throwIfAborted(signal);
  } finally {
    unlink();
  }
  const mimeType = baseMime(sabr.format.mimeType);
  const blob = new Blob(chunks, { type: mimeType });
  return {
    blob,
    mimeType: blob.type,
    codec: codecOf(sabr.format.mimeType),
    bitrate: sabr.format.bitrate,
    contentLength: blob.size,
  };
}

export async function openTvAudioStream(
  videoId: string,
  options: TvAudioOptions = {},
): Promise<TvProgressiveAudioStream> {
  const sabr = startTvSabr(await prepareTvDownload(videoId, options.signal));
  const { format } = sabr;
  if (!canFeedMediaSource(format.mimeType)) {
    sabr.abort();
    throw new InnertubeError(
      `MediaSource cannot play ${format.mimeType}.`,
      415,
    );
  }

  const first = await readFirstChunk(sabr, options.signal);
  const feed = createMediaSourceFeed(format.mimeType, format.durationMs / 1000);
  const mimeType = baseMime(format.mimeType);
  const chunks = [first];
  feed.append(first);

  const completed = (async () => {
    try {
      await drainChunks(sabr, (chunk) => {
        chunks.push(chunk);
        feed.append(chunk);
      });
      feed.end();
      return new Blob(chunks, { type: mimeType });
    } catch (error) {
      feed.fail();
      throw error;
    }
  })();
  completed.catch(() => undefined);

  return {
    url: feed.url,
    mimeType,
    codec: codecOf(format.mimeType),
    bitrate: format.bitrate,
    contentLength: format.contentLength,
    completed,
    needsFullSource: feed.overflowed,
    release: () => {
      sabr.abort();
      feed.dispose();
    },
  };
}
