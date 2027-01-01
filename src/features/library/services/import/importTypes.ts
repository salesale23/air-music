import type { ImportedTrack, ImportSource } from "@/shared/contracts";

/** Error shown when a public playlist resolved but had no playable tracks. */
export const EMPTY_IMPORTED_PLAYLIST_MESSAGE =
  "No tracks found in the imported playlist. Make sure the playlist is public and contains available tracks.";

export interface ClientImportedTrack extends ImportedTrack {
  artistIds?: (string | undefined)[];
  albumId?: string;
}

export interface ClientImportedPlaylist {
  source: ImportSource;
  sourceUrl: string;
  title: string;
  description?: string;
  /** Original playlist cover/artwork URL from the source. */
  coverUrl?: string;
  tracks: ClientImportedTrack[];
  canonicalTrackIds?: string[];
}
