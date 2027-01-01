/**
 * Catalog shapes returned by @air/soundcloud, mirroring @air/ytmusic:
 * tracks are `sc:<n>`, artists `sc_user_<n>`, sets `sc_playlist_<n>`.
 */

export interface Cover {
  url: string;
  width: number | null;
  height: number | null;
  fallbackUrl?: string;
}

export interface TrackArtist {
  id: string | null;
  name: string;
}

export interface Track {
  id: string;
  title: string;
  artists: TrackArtist[];
  durationMs: number | null;
  album?: { id: string; title: string };
  cover?: Cover;
  explicit?: boolean;
  plays?: number;
  genre?: string;
  tags?: string[];
}

export type ListedTrack = Track & { type?: "track" };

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