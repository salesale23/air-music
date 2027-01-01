import type { ImportedTrack } from "@/shared/contracts";
import { collectByKey } from "@/shared/utils/json";
import { mapInnertubeTrack } from "@air/ytmusic";
import { youtubeThumbnailUrl } from "./youtubeUrl";

export interface YoutubePlaylistTrack extends ImportedTrack {
  artistIds?: (string | undefined)[];
  albumId?: string;
}

function toPlaylistTrack(
  rawRenderer: unknown,
  seenIds: Set<string>,
): YoutubePlaylistTrack | null {
  const mapped = mapInnertubeTrack({
    musicResponsiveListItemRenderer: rawRenderer,
  });
  if (!mapped || seenIds.has(mapped.id)) return null;
  seenIds.add(mapped.id);

  const { artists } = mapped;
  return {
    sourceId: mapped.id,
    title: mapped.title,
    artists: artists.map((artist) => artist.name),
    artistIds: artists.map((artist) => artist.id ?? undefined),
    album: mapped.album?.title,
    albumId: mapped.album?.id,
    durationMs: mapped.durationMs ?? undefined,
    coverUrl: mapped.cover?.url ?? youtubeThumbnailUrl(mapped.id),
  };
}

export function parseInnertubeTracks(
  body: unknown,
  seenIds: Set<string>,
  tracks: YoutubePlaylistTrack[],
): void {
  const renderers = collectByKey(body, "musicResponsiveListItemRenderer");
  for (const rawRenderer of renderers) {
    const track = toPlaylistTrack(rawRenderer, seenIds);
    if (track) tracks.push(track);
  }
}
