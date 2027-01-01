import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadAudioBytes } from "./chunkedAudioDownload";

const streamUrl =
  "https://rr1---sn-abc.googlevideo.com/videoplayback?expire=1&itag=251";
const proxyUrl = "https://api.air.example/v1/playback/pb/media";
const source = Uint8Array.from({ length: 2500 }, (_, index) => index % 251);
const options = { contentLength: source.length, chunkSize: 1000 };

const rangeOf = (input: unknown) =>
  new URL(String(input)).searchParams.get("range");

function rangeServer(failOnceFor?: string) {
  const failed = new Set<string>();
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const range = rangeOf(input);
    if (!range) return new Response(source.slice(), { status: 200 });
    if (range === failOnceFor && !failed.has(range)) {
      failed.add(range);
      return new Response("busy", { status: 503 });
    }
    const [start, end] = range.split("-").map(Number);
    return new Response(source.slice(start, end + 1), { status: 200 });
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("downloadAudioBytes", () => {
  it("downloads googlevideo audio as parallel range chunks and reassembles it in order", async () => {
    const fetchSpy = rangeServer();
    const bytes = await downloadAudioBytes(streamUrl, options);

    expect(bytes).toEqual(source);
    const ranges = fetchSpy.mock.calls.map(([input]) => rangeOf(input)).sort();
    expect(ranges).toEqual(["0-999", "1000-1999", "2000-2499"]);
  });

  it("retries a failed chunk once", async () => {
    rangeServer("1000-1999");
    await expect(downloadAudioBytes(streamUrl, options)).resolves.toEqual(
      source,
    );
  });

  it("rejects when a chunk comes back short instead of caching a truncated file", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(new Uint8Array(10), { status: 200 }),
    );
    await expect(downloadAudioBytes(streamUrl, options)).rejects.toThrow(
      /10 of 1000 bytes/,
    );
  });

  it("uses a single request when the size is unknown or the host is not googlevideo", async () => {
    const fetchSpy = rangeServer();
    await expect(downloadAudioBytes(streamUrl)).resolves.toEqual(source);
    await expect(
      downloadAudioBytes(proxyUrl, { contentLength: 2500 }),
    ).resolves.toEqual(source);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("returns null for a partial single-request response", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(new Uint8Array(4), {
        status: 206,
        headers: { "content-range": "bytes 0-3/1000000" },
      }),
    );
    await expect(downloadAudioBytes(proxyUrl)).resolves.toBeNull();
  });
});
