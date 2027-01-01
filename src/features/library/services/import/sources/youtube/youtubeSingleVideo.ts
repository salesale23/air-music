import { fetchYoutubeVideoMeta, youtubeThumbnailUrl } from "@/shared/youtube";
import type { ClientImportedPlaylist } from "../../importTypes";
import { withoutArtistPrefix } from "../../shared/titles";

// Fallback title, artist name and source tag for single-video imports.
const FALLBACK_TITLE = "YouTube Track";
const FALLBACK_ARTIST = "YouTube";
const IMPORT_SOURCE = "youtube";

export async function importYoutubeSingleVideo(
  videoId: string,
  rawUrl: string,
  signal?: AbortSignal,
): Promise<ClientImportedPlaylist> {
  const meta = await fetchYoutubeVideoMeta(videoId, signal);
  const title = meta.title ?? FALLBACK_TITLE;
  const artist = meta.artist ?? FALLBACK_ARTIST;

  const trimmedTitle = title.trim();
  const cleanArtist = artist.trim() || FALLBACK_ARTIST;
  const cleanTitle =
    withoutArtistPrefix(trimmedTitle, cleanArtist) || trimmedTitle;
  const coverUrl = youtubeThumbnailUrl(videoId);

  return {
    source: IMPORT_SOURCE,
    sourceUrl: rawUrl,
    title: cleanTitle,
    tracks: [
      {
        sourceId: videoId,
        title: cleanTitle,
        artists: [cleanArtist],
        coverUrl,
      },
    ],
    canonicalTrackIds: [videoId],
  };
}
