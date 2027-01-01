import type { TrackAudioVariant } from "../contracts";

/**
 * The client's Track: one playable item as the UI and stores carry it.
 * Catalog mappers (@air/ytmusic, @air/soundcloud) produce their own shapes;
 * this is the flattened form persisted in local libraries and queues.
 */

export interface TrackArtist {
  id?: string;
  name: string;
}

export interface Track {
  id: string;
  playlistItemId?: string;
  title: string;
  /** Joined display names, e.g. "Artist A & Artist B". */
  artists: string;
  artistId?: string;
  artistList?: TrackArtist[];
  coverUrl: string;
  durationMs: number;
  playCount: number;
  /** Catalog play/view count where the source shows one. */
  plays?: number;
  explicit?: boolean;
  audioVariant?: TrackAudioVariant;
  /** Listed but not playable yet (upcoming album): greyed out and skipped. */
  unavailable?: boolean;
  /** "premium" when unavailable is a Premium-only release; absent means not out yet. */
  unavailableReason?: "premium";
  releaseDate?: string;
  addedAt?: string;
  album?: { id: string; title: string };
  sources?: string[];
  genre?: string;
  tags?: string[];
  spotifyId?: string;
}