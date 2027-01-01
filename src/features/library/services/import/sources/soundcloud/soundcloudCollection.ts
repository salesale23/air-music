import { trimmedString, type JsonRecord } from "@/shared/utils/json";

export interface SoundCloudCollection {
  title: string;
  description?: string;
  /** Set/playlist artwork — per-track fallback when a track has none of its own. */
  artworkUrl?: string;
  rawTracks: JsonRecord[];
}

export function createSoundCloudCollection(): SoundCloudCollection {
  return { title: "Imported SoundCloud playlist", rawTracks: [] };
}

/**
 * Copies the title, description and set artwork a resolved playlist or
 * hydrated set carries onto the collection. Hydration overwrites the artwork;
 * the API resolve keeps an artwork the page already provided.
 */
export function applySoundCloudMeta(
  collection: SoundCloudCollection,
  data: JsonRecord | undefined,
  overwriteArtwork = true,
): void {
  const title = trimmedString(data?.title);
  const description = trimmedString(data?.description);
  const artworkUrl = trimmedString(data?.artwork_url);
  if (title) collection.title = title;
  if (description) collection.description = description;
  if (artworkUrl && (overwriteArtwork || !collection.artworkUrl))
    collection.artworkUrl = artworkUrl;
}
