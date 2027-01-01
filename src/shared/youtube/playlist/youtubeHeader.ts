import { findFirst, stringValue } from "@/shared/utils/json";
import { getText } from "@air/ytmusic";

export interface YoutubePlaylistHeader {
  title: string;
  description?: string;
  coverUrl?: string;
}

const FALLBACK_TITLE = "Imported playlist";

/** the last non-empty url in the first thumbnail list found under a node */
function lastThumbnailUrl(node: unknown): string | undefined {
  const list = findFirst(node, "thumbnails");
  if (!Array.isArray(list)) return undefined;
  const urls: string[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const url = (item as Record<string, unknown>).url;
    if (typeof url === "string" && url.length > 0) urls.push(url);
  }
  return urls.at(-1) ?? urls[0];
}

function coverUrlFrom(node: unknown): string | undefined {
  const record = node as Record<string, unknown> | undefined;
  const url = stringValue(record?.thumbnail) ?? lastThumbnailUrl(node);
  return url || undefined;
}

export function parseYoutubePlaylistHeader(
  body: unknown,
): YoutubePlaylistHeader {
  const responsive = findFirst(body, "musicResponsiveHeaderRenderer");
  const editable = findFirst(body, "musicEditablePlaylistDetailHeaderRenderer");
  const detail =
    findFirst(body, "musicDetailHeaderRenderer") ??
    findFirst(editable?.header, "musicDetailHeaderRenderer");
  const generic = findFirst(body, "musicHeaderRenderer");
  const playlist = findFirst(body, "playlistHeaderRenderer");
  const microformat = findFirst(body, "microformatDataRenderer");

  const title =
    getText(responsive?.title) ??
    getText(editable?.header) ??
    getText(detail?.title) ??
    getText(generic?.title) ??
    getText(playlist?.title) ??
    stringValue(microformat?.title) ??
    FALLBACK_TITLE;

  const description =
    getText(responsive?.description) ??
    getText(detail?.description) ??
    stringValue(microformat?.description);

  const coverUrl = [responsive, detail, generic, playlist, microformat]
    .map((node) => coverUrlFrom(node))
    .find((url) => Boolean(url));

  const header: YoutubePlaylistHeader = { title };
  if (description) header.description = description;
  if (coverUrl) header.coverUrl = coverUrl;
  return header;
}
