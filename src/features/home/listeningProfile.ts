import type { Track as AudioTrack } from "@/shared/types";

export const LISTENING_PROFILE_STORAGE_KEY: string = "air:listening-profile:v1";
export const COLD_START_MIN_PLAYS: number = 5;
const MAX_ENTRIES = 400;

type GenreWords = Record<string, string[]>;

const wordList = (words: string[]): string[] => words;

export const GENRE_KEYWORDS: GenreWords = {
  rock: wordList(["rock", "grunge", "punk", "shoegaze", "post-punk"]),
  metal: wordList([
    "metal",
    "thrash",
    "deathcore",
    "blackmetal",
    "nu-metal",
    "hardcore",
  ]),
  pop: wordList(["pop", "dance-pop", "electropop"]),
  "hip-hop": wordList([
    "hip-hop",
    "hiphop",
    "rap",
    "trap",
    "grime",
    "boom bap",
  ]),
  electronic: wordList([
    "electronic",
    "edm",
    "house",
    "techno",
    "trance",
    "dubstep",
    "drum and bass",
    "drum & bass",
    "dnb",
  ]),
  indie: wordList(["indie", "alternative", "alt-rock", "dream pop"]),
  jazz: wordList(["jazz", "bebop", "swing", "fusion"]),
  classical: wordList([
    "classical",
    "orchestral",
    "symphony",
    "baroque",
    "sonata",
  ]),
  country: wordList(["country", "americana", "folk", "bluegrass"]),
  rnb: wordList(["r&b", "rnb", "soul", "funk", "motown", "blues"]),
  latin: wordList(["latin", "reggaeton", "salsa", "bachata", "merengue"]),
  lofi: wordList(["lo-fi", "lofi", "chillhop", "ambient", "chill"]),
  "k-pop": wordList(["k-pop", "kpop"]),
};

const KNOWN_ARTIST_GENRES: GenreWords = {
  slipknot: wordList(["metal"]),
  metallica: wordList(["metal"]),
  "iron maiden": wordList(["metal"]),
  "black sabbath": wordList(["metal"]),
  slayer: wordList(["metal"]),
  panic: wordList(["metal"]),
  "linkin park": wordList(["rock", "metal"]),
  nirvana: wordList(["rock"]),
  "pearl jam": wordList(["rock"]),
  "foo fighters": wordList(["rock"]),
  "red hot chili peppers": wordList(["rock", "funk"]),
  "arctic monkeys": wordList(["indie", "rock"]),
  radiohead: wordList(["indie", "rock"]),
  "the strokes": wordList(["indie", "rock"]),
  "tame impala": wordList(["indie"]),
  "taylor swift": wordList(["pop", "country"]),
  beyonce: wordList(["pop", "rnb"]),
  "ed sheeran": wordList(["pop"]),
  "billie eilish": wordList(["pop"]),
  dua: wordList(["pop"]),
  "dua lipa": wordList(["pop"]),
  "ariana grande": wordList(["pop"]),
  "harry styles": wordList(["pop"]),
  drake: wordList(["hip-hop", "rnb"]),
  "kendrick lamar": wordList(["hip-hop"]),
  eminem: wordList(["hip-hop"]),
  "jay-z": wordList(["hip-hop"]),
  "kanye west": wordList(["hip-hop"]),
  "travis scott": wordList(["hip-hop"]),
  "post malone": wordList(["hip-hop", "pop"]),
  "daft punk": wordList(["electronic"]),
  avicii: wordList(["electronic"]),
  deadmau5: wordList(["electronic"]),
  skrillex: wordList(["electronic"]),
  "the weeknd": wordList(["rnb", "pop"]),
  "bruno mars": wordList(["pop", "rnb", "funk"]),
  "miles davis": wordList(["jazz"]),
  "john coltrane": wordList(["jazz"]),
  beethoven: wordList(["classical"]),
  mozart: wordList(["classical"]),
  chopin: wordList(["classical"]),
  "johnny cash": wordList(["country"]),
  "luke combs": wordList(["country"]),
  shakira: wordList(["latin", "pop"]),
  "bad bunny": wordList(["latin"]),
};

export const inferGenres = (text: string): string[] => {
  const searchText = ` ${text.toLowerCase()} `;
  const genres = new Set<string>();
  for (const [genre, words] of Object.entries(GENRE_KEYWORDS)) {
    for (const word of words) {
      if (!searchText.includes(word)) continue;
      genres.add(genre);
      break;
    }
  }
  for (const [artist, known] of Object.entries(KNOWN_ARTIST_GENRES)) {
    if (!searchText.includes(artist)) continue;
    for (const genre of known) genres.add(genre);
  }
  return Array.from(genres);
};

export const genresForTrack = (
  item: AudioTrack,
  hints: string[] = [],
): string[] => {
  const parts = [
    item.artists,
    item.title,
    item.album?.title ?? "",
    item.genre ?? "",
    ...(item.tags ?? []),
  ];
  const inferred = inferGenres(parts.join(" "));
  return [...new Set([...hints, ...inferred])];
};

type PlayEntry = {
  trackId: string;
  title: string;
  artists: string;
  artistKeys: string[];
  artistNames: string[];
  artistIds: string[];
  coverUrl: string;
  durationMs: number;
  albumTitle?: string;
  sources?: string[];
  genres: string[];
  plays: number;
  skips: number;
  completions: number;
  scoreSum: number;
  completionSum: number;
  lastPlayedAt: number;
};
export type TrackPlayEntry = PlayEntry;

type ProfileData = {
  version: 1;
  entries: Record<string, PlayEntry>;
  totalEvents: number;
  lastEventAt: number;
};
export type ListeningProfileData = ProfileData;

type GenreScore = {
  genre: string;
  plays: number;
  score: number;
  completionRate: number;
};
export type GenreAffinity = GenreScore;

type ArtistScore = {
  key: string;
  name: string;
  plays: number;
  score: number;
};
export type ArtistAffinity = ArtistScore;

type SummaryShape = {
  coldStart: boolean;
  totalPlays: number;
  topGenres: GenreScore[];
  topArtists: ArtistScore[];
  recentTrackIds: string[]; // newest first
  recentEntries: PlayEntry[];
  topTrackId?: string;
};
export type ProfileSummary = SummaryShape;

type EventStatsShape = {
  playedMs: number;
  completed: boolean;
  skipped: boolean;
};
export type ListenEventStats = EventStatsShape;

type ProfileStoreShape = {
  load(): ProfileData | null;
  save(data: ProfileData): void;
};
export type ProfileStorage = ProfileStoreShape;

export const createMemoryProfileStorage = (
  initial: ProfileData | null = null,
): ProfileStoreShape & { data: ProfileData | null } => {
  let saved: ProfileData | null = initial;
  return {
    get data() {
      return saved;
    },
    load: () => saved,
    save: (next) => {
      saved = next;
    },
  };
};

const browserStorageAdapter = (): ProfileStoreShape => {
  return {
    load() {
      try {
        const cachedRaw = window.localStorage.getItem(
          LISTENING_PROFILE_STORAGE_KEY,
        );
        if (!cachedRaw) return null;
        const decoded = JSON.parse(cachedRaw) as ProfileData;
        const valid = Boolean(
          decoded && decoded.version === 1 && decoded.entries,
        );
        return valid ? decoded : null;
      } catch {
        return null;
      }
    },
    save(data) {
      try {
        window.localStorage.setItem(
          LISTENING_PROFILE_STORAGE_KEY,
          JSON.stringify(data),
        );
      } catch {
        // storage full/blocked: profile stays in memory
      }
    },
  };
};

const makeEmptyProfileData = (): ProfileData => {
  const data: ProfileData = {
    version: 1,
    entries: {},
    totalEvents: 0,
    lastEventAt: 0,
  };
  return data;
};

export const emptyProfileForTest = (): ProfileData => makeEmptyProfileData();

/** how much of the song was heard, from 0 to 1 */
const completionOf = (eventStats: EventStatsShape, totalMs: number): number => {
  if (eventStats.completed) return 1;
  if (totalMs <= 0) return 0;
  return Math.min(1, eventStats.playedMs / totalMs);
};

/** how much a listen counts towards taste, with skips counting least */
const listenWeight = (
  eventStats: EventStatsShape,
  completion: number,
): number => {
  if (eventStats.completed) return 1;
  if (completion >= 0.5) return 0.7;
  return eventStats.skipped ? 0.1 : 0.35;
};

const artistNamesFrom = (item: AudioTrack): string[] => {
  if (item.artistList?.length) {
    return item.artistList.map((artist) => artist.name).filter(Boolean);
  }
  return item.artists
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
};

const artistIdsFrom = (item: AudioTrack): string[] => {
  return (item.artistList ?? [])
    .map((artist) => artist.id ?? "")
    .filter(Boolean);
};

export const applyListen = (
  profileData: ProfileData,
  item: AudioTrack,
  eventStats: EventStatsShape,
  now: number,
): ProfileData => {
  const durationMs = item.durationMs > 0 ? item.durationMs : 0;
  const completionRate = completionOf(eventStats, durationMs);
  const weight = listenWeight(eventStats, completionRate);
  const names = artistNamesFrom(item);
  const ids = artistIdsFrom(item);
  const previous = profileData.entries[item.id];
  const genres = new Set<string>(previous?.genres ?? []);
  for (const genre of genresForTrack(item)) genres.add(genre);
  const entry: PlayEntry = {
    trackId: item.id,
    title: item.title,
    artists: item.artists,
    artistKeys: names.map((name) => name.toLowerCase()),
    artistNames: names,
    artistIds: ids,
    coverUrl: item.coverUrl,
    durationMs,
    genres: Array.from(genres),
    plays: (previous?.plays ?? 0) + 1,
    skips: (previous?.skips ?? 0) + (eventStats.skipped ? 1 : 0),
    completions: (previous?.completions ?? 0) + (eventStats.completed ? 1 : 0),
    scoreSum: (previous?.scoreSum ?? 0) + weight,
    completionSum: (previous?.completionSum ?? 0) + completionRate,
    lastPlayedAt: now,
  };
  if (item.album?.title) entry.albumTitle = item.album.title;
  if (item.sources?.length) entry.sources = item.sources;
  const entries = { ...profileData.entries, [item.id]: entry };
  const entryKeys = Object.keys(entries);
  if (entryKeys.length > MAX_ENTRIES) {
    const excess = entryKeys.length - MAX_ENTRIES;
    const oldest = entryKeys
      .sort((a, b) => entries[a].lastPlayedAt - entries[b].lastPlayedAt)
      .slice(0, excess);
    for (const key of oldest) delete entries[key];
  }
  return {
    version: 1,
    entries,
    totalEvents: profileData.totalEvents + 1,
    lastEventAt: now,
  };
};

const byScoreThenPlays = <T extends { score: number; plays: number }>(
  a: T,
  b: T,
): number => b.score - a.score || b.plays - a.plays;

export const buildProfile = (profileData: ProfileData): SummaryShape => {
  const entries = Object.values(profileData.entries);
  const genreMap = new Map<string, GenreScore>();
  const artistMap = new Map<string, ArtistScore>();
  for (const entry of entries) {
    for (const genre of entry.genres) {
      const current = genreMap.get(genre) ?? {
        genre,
        plays: 0,
        score: 0,
        completionRate: 0,
      };
      current.plays += entry.plays;
      current.score += entry.scoreSum;
      current.completionRate = 0;
      genreMap.set(genre, current);
    }
    entry.artistKeys.forEach((key, index) => {
      const current = artistMap.get(key) ?? {
        key,
        name: entry.artistNames[index] ?? key,
        plays: 0,
        score: 0,
      };
      current.plays += entry.plays;
      current.score += entry.scoreSum;
      artistMap.set(key, current);
    });
  }
  const completionTotals = new Map<string, number>();
  for (const entry of entries) {
    for (const genre of entry.genres) {
      const total = (completionTotals.get(genre) ?? 0) + entry.completionSum;
      completionTotals.set(genre, total);
    }
  }
  const topGenres = [...genreMap.values()].sort(byScoreThenPlays);
  for (const genre of topGenres) {
    genre.completionRate =
      genre.plays > 0
        ? (completionTotals.get(genre.genre) ?? 0) / genre.plays
        : 0;
  }
  const topArtists = [...artistMap.values()].sort(byScoreThenPlays);
  const recentEntries = [...entries]
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 30);
  const bestEntry = [...entries].sort((a, b) => b.scoreSum - a.scoreSum)[0];
  return {
    coldStart:
      profileData.totalEvents < COLD_START_MIN_PLAYS || topGenres.length === 0,
    totalPlays: profileData.totalEvents,
    topGenres,
    topArtists,
    recentTrackIds: recentEntries.map((entry) => entry.trackId),
    recentEntries,
    ...(bestEntry ? { topTrackId: bestEntry.trackId } : {}),
  };
};

type Listener = () => void;

export class ListeningProfileStore /* persisted taste profile */ {
  // persisted taste profile store
  private profileData: ProfileData;
  private subscribers = new Set<Listener>();

  constructor(private storage: ProfileStoreShape) {
    this.profileData = storage.load() ?? makeEmptyProfileData();
  }

  recordListen(
    item: AudioTrack,
    eventStats: EventStatsShape,
    now: number = Date.now(),
  ): void {
    if (!item.id || !item.title) return;
    if (eventStats.playedMs < 3000 && !eventStats.completed) return;
    this.profileData = applyListen(this.profileData, item, eventStats, now);
    this.storage.save(this.profileData);
    this.notify();
  }

  private notify(): void {
    for (const subscriber of this.subscribers) subscriber();
  }

  getData(): ProfileData {
    return this.profileData;
  }

  getSummary(): SummaryShape {
    return buildProfile(this.profileData);
  }

  getVersionSnapshot(): string {
    return this.profileData.totalEvents + ":" + this.profileData.lastEventAt;
  }

  subscribe(subscriber: Listener): () => void {
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }
}

const defaultStorage = (): ProfileStoreShape => {
  if (typeof window !== "undefined" && window.localStorage) {
    return browserStorageAdapter();
  }
  return createMemoryProfileStorage();
};

export const listeningProfile = new ListeningProfileStore(defaultStorage());

export const recordListen = (
  item: AudioTrack,
  eventStats: EventStatsShape,
): void => {
  listeningProfile.recordListen(item, eventStats);
};
