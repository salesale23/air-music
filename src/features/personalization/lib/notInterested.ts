import type { NotInterestedEntry } from "./accountData";

export interface NotInterestedTrackLike {
  id: string;
  title: string;
  artists: string;
  artistList?: { name: string }[];
  genre?: string;
  tags?: string[];
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function splitArtists(artists: string): string[] {
  return artists
    .split(/\s*(?:,|&|;|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b)\s*/i)
    .map((name) => normalizeText(name))
    .filter(Boolean);
}

/** credited artist names, including the structured list when the track carries one */
export function artistNamesOf(track: NotInterestedTrackLike): string[] {
  const names = new Set(splitArtists(track.artists));
  for (const artist of track.artistList ?? []) {
    const key = normalizeText(artist.name);
    if (key) names.add(key);
  }
  return [...names];
}

function primaryArtistKey(artists: string): string {
  return splitArtists(artists)[0] ?? normalizeText(artists);
}

function entryArtistKeys(entry: NotInterestedEntry): string[] {
  return splitArtists(entry.artist);
}

function songKey(title: string, artist: string): string {
  return `${normalizeText(title)}|${normalizeText(artist)}`;
}

/** True when this exact song (or a same-title copy by the same lead artist) was marked. */
export function isNotInterestedTrack(
  track: { id: string; title: string; artists: string },
  entries: readonly NotInterestedEntry[],
): boolean {
  if (entries.length === 0) return false;
  const artist = primaryArtistKey(track.artists);
  const key = songKey(track.title, artist);
  return entries.some((entry) => {
    if (entry.id === track.id) return true;
    return entry.title !== "" && songKey(entry.title, entryArtistKeys(entry)[0] ?? "") === key;
  });
}

/** True when any credited artist is on the Not Interested list. */
export function isNotInterestedArtist(
  track: NotInterestedTrackLike,
  entries: readonly NotInterestedEntry[],
): boolean {
  if (entries.length === 0) return false;
  const blocked = new Set<string>();
  for (const entry of entries) {
    for (const key of entryArtistKeys(entry)) blocked.add(key);
  }
  if (blocked.size === 0) return false;
  return artistNamesOf(track).some((name) => blocked.has(name));
}

/** Not Interested hides the song and everything by the marked artist. */
export function isNotInterested(
  track: NotInterestedTrackLike,
  entries: readonly NotInterestedEntry[],
): boolean {
  return isNotInterestedArtist(track, entries) || isNotInterestedTrack(track, entries);
}

export function filterNotInterested<T extends NotInterestedTrackLike>(
  tracks: readonly T[],
  entries: readonly NotInterestedEntry[],
): T[] {
  if (entries.length === 0) return [...tracks];
  return tracks.filter((track) => !isNotInterested(track, entries));
}

/**
 * Shows less similar music without blocking a genre: tracks sharing a genre or a tag
 * with a Not Interested song are moved to the back of the list, not removed.
 */
export function downrankSimilar<T extends NotInterestedTrackLike>(
  tracks: readonly T[],
  entries: readonly NotInterestedEntry[],
): T[] {
  if (entries.length === 0) return [...tracks];
  const genres = new Set<string>();
  const tags = new Set<string>();
  for (const entry of entries) {
    if (entry.genre) genres.add(entry.genre.trim().toLowerCase());
    for (const tag of entry.tags ?? []) tags.add(tag.trim().toLowerCase());
  }
  if (genres.size === 0 && tags.size === 0) return [...tracks];
  const similar = (track: T): boolean => {
    if (track.genre && genres.has(track.genre.trim().toLowerCase())) return true;
    return (track.tags ?? []).some((tag) => tags.has(tag.trim().toLowerCase()));
  };
  const first: T[] = [];
  const later: T[] = [];
  for (const track of tracks) (similar(track) ? later : first).push(track);
  return [...first, ...later];
}

/** Removes Not Interested songs/artists and pushes similar-sounding ones down. */
export function applyNotInterested<T extends NotInterestedTrackLike>(
  tracks: readonly T[],
  entries: readonly NotInterestedEntry[],
): T[] {
  return downrankSimilar(filterNotInterested(tracks, entries), entries);
}
