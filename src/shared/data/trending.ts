import type { Track } from "@/shared/types";

// Stable playlist id, display title and page size for the trending collection.
const TRENDING_ID = "air-trending";
const TRENDING_NAME = "Trending on YouTube Music";
const DEFAULT_TRENDING_LIMIT = 20;

export const TRENDING_PLAYLIST_ID = TRENDING_ID;
export const TRENDING_TITLE = TRENDING_NAME;

export interface TrendingAlbum {
  artist: string;
  coverUrl: string;
  id: string;
  title: string;
  totalTracks: number;
}

export function trendingTracks(_limit = DEFAULT_TRENDING_LIMIT): Track[] {
  return [];
}

export function trendingAlbums(): TrendingAlbum[] {
  return [];
}

export function recommendedMixTracks(): Track[] {
  return [];
}

export function isTrendingTrack(_id: string): boolean {
  return false;
}
