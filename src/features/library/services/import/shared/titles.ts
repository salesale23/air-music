import { normalizeWords } from "@/shared/media/matching";

// Leading title segment followed by a dash separator and the rest of the title.
const ARTIST_TITLE_PATTERN = /^(.+?)\s*[-–—]\s*(.+)$/;

export function withoutArtistPrefix(
  title: string,
  artist: string | undefined,
): string {
  if (!artist) return title;
  const trimmed = title.trim();
  const match = ARTIST_TITLE_PATTERN.exec(trimmed);
  if (!match) return title;
  const [, prefix, rest] = match;
  if (normalizeWords(prefix) !== normalizeWords(artist)) return title;
  return rest.trim();
}
