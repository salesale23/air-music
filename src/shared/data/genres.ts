/**
 * Tags available for playlists. The id is the value stored on this computer;
 * the label is displayed unchanged in every language.
 */
export interface PlaylistGenre {
  id: string;
  label: string;
}

// Id and display text pairs, in the order shown by the genre picker.
const GENRE_ENTRIES: readonly (readonly [string, string])[] = [
  ["afrobeats", "Afrobeats"],
  ["alternative", "Alternative"],
  ["ambient", "Ambient"],
  ["blues", "Blues"],
  ["classical", "Classical"],
  ["country", "Country"],
  ["dance", "Dance"],
  ["electronic", "Electronic"],
  ["folk", "Folk"],
  ["funk", "Funk"],
  ["gospel", "Gospel"],
  ["hip-hop", "Hip-Hop"],
  ["house", "House"],
  ["indie", "Indie"],
  ["jazz", "Jazz"],
  ["j-pop", "J-Pop"],
  ["k-pop", "K-Pop"],
  ["latin", "Latin"],
  ["lo-fi", "Lo-Fi"],
  ["metal", "Metal"],
  ["other", "Other"],
  ["pop", "Pop"],
  ["punk", "Punk"],
  ["r-and-b", "R&B"],
  ["reggae", "Reggae"],
  ["rock", "Rock"],
  ["soundtrack", "Soundtrack"],
  ["soul", "Soul"],
  ["techno", "Techno"],
  ["world", "World"],
];

export const PLAYLIST_GENRES: readonly PlaylistGenre[] = GENRE_ENTRIES.map(
  ([id, label]) => ({ id, label }),
);

const GENRE_LABELS = new Map(
  PLAYLIST_GENRES.map((genre) => [genre.id, genre.label]),
);

export function isGenreId(value: unknown): value is string {
  if (typeof value !== "string") return false;
  return GENRE_LABELS.has(value);
}

/** Display name for a genre; ids from another version fall back to themselves. */
export function genreLabel(id: string): string {
  const label = GENRE_LABELS.get(id);
  return label ?? id;
}

/** Filters to known genres, removing repeats while keeping list order. */
export function sortGenreIds(ids: Iterable<string>): string[] {
  const wanted = new Set(ids);
  const ordered: string[] = [];
  for (const genre of PLAYLIST_GENRES) {
    if (wanted.has(genre.id)) ordered.push(genre.id);
  }
  return ordered;
}
