const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "music.youtube.com",
  "m.youtube.com",
  "youtu.be",
]);

export const YOUTUBE_THUMBNAIL_HOST = "i.ytimg.com";

const VIDEO_ID_LENGTH = 11;
const PATH_MARKERS = ["v", "embed"];

export function isYoutubeHost(host: string): boolean {
  return YOUTUBE_HOSTS.has(host);
}

export function playlistIdFromYoutube(rawUrl: string): string | undefined {
  let id: string | null;
  try {
    id = new URL(rawUrl).searchParams.get("list");
  } catch {
    return undefined;
  }
  if (!id) return undefined;
  return id.startsWith("VL") ? id : `VL${id}`;
}

export function videoIdFromYoutube(rawUrl: string): string | undefined {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return undefined;
  }

  if (url.hostname === "youtu.be") {
    const [firstSegment] = url.pathname.slice(1).split("/");
    const id = firstSegment?.split("?")[0];
    return id?.length === VIDEO_ID_LENGTH ? id : undefined;
  }

  const fromQuery = url.searchParams.get("v");
  if (fromQuery?.length === VIDEO_ID_LENGTH) return fromQuery;

  const segments = url.pathname.split("/");
  for (const marker of PATH_MARKERS) {
    const at = segments.indexOf(marker);
    if (at === -1) continue;
    const candidate = segments[at + 1];
    return candidate?.length === VIDEO_ID_LENGTH ? candidate : undefined;
  }
  return undefined;
}

export function youtubeThumbnailUrl(videoId: string): string {
  return `https://${YOUTUBE_THUMBNAIL_HOST}/vi/${videoId}/hqdefault.jpg`;
}
