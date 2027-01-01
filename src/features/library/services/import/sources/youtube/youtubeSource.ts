import {
  fetchYoutubePlaylist,
  playlistIdFromYoutube,
  videoIdFromYoutube,
} from "@/shared/youtube";
import type { ClientImportedPlaylist } from "../../importTypes";
import { importYoutubeSingleVideo } from "./youtubeSingleVideo";

// Error messages and import source tag for YouTube imports.
const MISSING_ID_MESSAGE =
  "YouTube URL must contain a valid playlist or video identifier.";
const EMPTY_PLAYLIST_MESSAGE =
  "No tracks could be extracted from this YouTube playlist. Check if the playlist is public.";
const IMPORT_SOURCE = "youtube";

export async function importYoutube(
  rawUrl: string,
  signal?: AbortSignal,
): Promise<ClientImportedPlaylist> {
  const playlistId = playlistIdFromYoutube(rawUrl);
  if (!playlistId) {
    const videoId = videoIdFromYoutube(rawUrl);
    if (videoId) {
      return importYoutubeSingleVideo(videoId, rawUrl, signal);
    }
    throw new Error(MISSING_ID_MESSAGE);
  }

  const playlist = await fetchYoutubePlaylist(playlistId, signal);

  if (playlist.tracks.length === 0) {
    throw new Error(EMPTY_PLAYLIST_MESSAGE);
  }

  const canonicalTrackIds = playlist.tracks.map((track) => track.sourceId);
  return {
    source: IMPORT_SOURCE,
    sourceUrl: rawUrl,
    ...playlist,
    canonicalTrackIds,
  };
}
