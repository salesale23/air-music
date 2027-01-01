/**
 * Catalog shapes returned by @air/ytmusic.
 * They mirror the app's wire Track (unknowns are null or omitted, never invented),
 * plus catalog-only extras: play counts, monthly listeners, release kinds.
 */

export interface Cover {
  url: string;
  width: number | null;
  height: number | null;
  /** Alternate URL when `url` fails (SoundCloud's original size). */
  fallbackUrl?: string;
}

export interface TrackArtist {
  id: string | null;
  name: string;
}

export type TrackAudioVariant = "music-video" | "premium-only";

export interface Track {
  id: string;
  title: string;
  artists: TrackArtist[];
  durationMs: number | null;
  album?: { id: string; title: string };
  cover?: Cover;
  explicit?: boolean;
  audioVariant?: TrackAudioVariant;
  /** Greyed-out row YouTube Music cannot play (upcoming album). Omitted when playable. */
  unavailable?: true;
  unavailableReason?: "premium";
  /** Play/view count shown on the row, as a number. Omitted where none is shown. */
  plays?: number;
}

export interface TrackDetails extends Track {
  releaseDate?: string;
  description?: string;
}

export type SearchType = "all" | "track" | "artist" | "album" | "playlist";

export type SearchResult =
  | (Track & { type: "track" })
  | { type: "artist"; id: string; name: string; cover?: Cover }
  | { type: "album"; id: string; title: string; artists: TrackArtist[]; year?: number; cover?: Cover }
  | { type: "playlist"; id: string; title: string; author?: string; cover?: Cover };

export interface ArtistAlbum {
  id: string;
  title: string;
  year?: number;
  cover?: Cover;
  explicit?: boolean;
  trackCount?: number;
  totalTracks?: number;
}

export interface ArtistRelease extends ArtistAlbum {
  releaseType: "single" | "ep";
}

export interface ArtistDetails {
  type: "artist";
  id: string;
  name: string;
  cover?: Cover;
  monthlyListeners?: string;
  followers?: number;
  bio?: string;
  verified: boolean;
  tracks: (Track & { type?: "track" })[];
  albums: ArtistAlbum[];
  singles: ArtistRelease[];
}

export interface AlbumDetails {
  type: "album";
  id: string;
  title: string;
  artists: TrackArtist[];
  year?: number;
  cover?: Cover;
  trackCount?: number;
  tracks: (Track & { type?: "track" })[];
}

export interface CatalogPlaylistDetails {
  type: "playlist";
  id: string;
  title: string;
  author?: string;
  description?: string;
  year?: number;
  cover?: Cover;
  trackCount?: number;
  tracks: (Track & { type?: "track" })[];
}

export interface RadioResponse {
  items: Track[];
}