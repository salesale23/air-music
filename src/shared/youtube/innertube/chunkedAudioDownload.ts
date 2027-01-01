import { runWorkerPool } from "@/shared/utils/workerPool";
import { createTranslatorSync, getStoredLocale } from "@/languages";

export interface AudioDownloadOptions {
  contentLength?: number;
  signal?: AbortSignal;
  chunkSize?: number;
  concurrency?: number;
}

const DEFAULT_CHUNK_SIZE = 1024 * 1024;
const DEFAULT_CONCURRENCY = 4;
const ATTEMPTS_PER_CHUNK = 2;

function translate(
  key: string,
  params: Record<string, string | number>,
): string {
  return createTranslatorSync(getStoredLocale())(key, params);
}

export function isGoogleVideoUrl(url: string): boolean {
  try {
    return new URL(url).hostname.endsWith(".googlevideo.com");
  } catch {
    return false;
  }
}

function rangedUrl(url: string, start: number, end: number): string {
  const target = new URL(url);
  target.searchParams.set("range", `${start}-${end}`);
  return target.toString();
}

/** one inclusive byte range, retried once; a short answer is an error, never a cached file */
async function readRange(
  url: string,
  start: number,
  end: number,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const expected = end - start + 1;
  let lastFailure: unknown = null;

  for (let attempt = 1; attempt <= ATTEMPTS_PER_CHUNK; attempt += 1) {
    try {
      const response = await fetch(rangedUrl(url, start, end), { signal });
      if (!response.ok) {
        throw new Error(
          translate("playback.chunk_http", {
            start,
            end,
            status: response.status,
          }),
        );
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength !== expected) {
        throw new Error(
          translate("playback.chunk_bytes", {
            start,
            end,
            got: bytes.byteLength,
            expected,
          }),
        );
      }
      return bytes;
    } catch (error) {
      if (signal?.aborted) throw error;
      lastFailure = error;
    }
  }
  throw lastFailure;
}

async function fetchInParallelRanges(
  url: string,
  total: number,
  options: AudioDownloadOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const chunkStarts: number[] = [];
  for (let start = 0; start < total; start += chunkSize)
    chunkStarts.push(start);

  const output = new Uint8Array(total);
  await runWorkerPool(
    chunkStarts,
    options.concurrency ?? DEFAULT_CONCURRENCY,
    async (start) => {
      const end = Math.min(start + chunkSize, total) - 1;
      const chunk = await readRange(url, start, end, options.signal);
      output.set(chunk, start);
    },
  );
  return output;
}

async function fetchWholeStream(
  url: string,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const response = await fetch(url, { signal });
  if (!response.ok && response.status !== 206) return null;

  const contentRange = response.headers.get("content-range") ?? "";
  const totalBytes = Number(/\/(\d+)$/.exec(contentRange)?.[1]);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (Number.isFinite(totalBytes) && bytes.byteLength < totalBytes) return null;
  return bytes;
}

export async function downloadAudioBytes(
  url: string,
  options: AudioDownloadOptions = {},
): Promise<Uint8Array<ArrayBuffer> | null> {
  const total = options.contentLength;
  const canRangeFetch = Boolean(total && total > 0 && isGoogleVideoUrl(url));
  const bytes = canRangeFetch
    ? await fetchInParallelRanges(url, total as number, options)
    : await fetchWholeStream(url, options.signal);
  return bytes && bytes.byteLength > 0 ? bytes : null;
}
