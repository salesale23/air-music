import { cleanBaseTitle, stripJunk } from "./junk";
import { getVersionTags } from "./versionTags";

export interface ParsedArtistTitle {
  artist?: string;
  title: string;
  rawArtist?: string;
  rawTitle?: string;
}

export interface SoundCloudMetadata {
  artist: string;
  title: string;
  cleanTitle: string;
  versionTags: Set<string>;
  searchQuery: string;
}

export const TITLE_DELIMITER = /\s*[-–—:|~]\s*/;

const present = (value: string | undefined, min: number) => Boolean(value && value.trim().length >= min);

/** Splits "Artist - Title" (or the "Title - Artist - ..." uploads shape) after junk stripping. */
export function parseArtistAndTitle(rawTitle: string): ParsedArtistTitle {
  const cleaned = stripJunk(rawTitle);
  const parts = cleaned.split(TITLE_DELIMITER);
  if (parts.length >= 3 && present(parts[1], 2) && present(parts[2], 1)) {
    const artist = parts[1]!.trim();
    const title = parts.slice(2).join(" - ").trim();
    return { artist, title, rawArtist: artist, rawTitle: title };
  }
  if (parts.length === 2 && present(parts[0], 2) && present(parts[1], 1) && /[^\p{N}\s]/u.test(parts[0]!)) {
    const artist = parts[0]!.trim();
    const title = parts[1]!.trim();
    return { artist, title, rawArtist: artist, rawTitle: title };
  }
  return { title: cleaned };
}

export function cleanSoundCloudMetadata(rawTitle: string, uploaderArtist?: string): SoundCloudMetadata {
  const parsed = parseArtistAndTitle(rawTitle);
  const title = stripJunk(parsed.title);
  const artist = (parsed.artist || uploaderArtist || "").trim();
  const alreadyPrefixed = artist.length > 0 && title.toLowerCase().startsWith(artist.toLowerCase());
  const searchQuery = artist && !alreadyPrefixed ? `${artist} ${title}` : title;
  return {
    artist,
    title,
    cleanTitle: cleanBaseTitle(title),
    versionTags: getVersionTags(rawTitle),
    searchQuery: squeeze(searchQuery),
  };
}

function squeeze(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}