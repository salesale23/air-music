import { searchCatalog } from "@/shared/youtube";
import { searchSoundCloudTracks } from "@/shared/media/soundcloud";
import { toClientTrack } from "@/shared/api/track";
import { fetchChartTracks } from "@/shared/data/trendingBrowse";
import type { Track as ClientTrack } from "@/shared/types";
import {
  listeningProfile,
  type TrackPlayEntry as PlayEntry,
} from "../listeningProfile";
import {
  resolveChartCountry,
  useChartCountryStore,
} from "../store/chartCountryStore";

/** style ids of the built-in sounds; server taste styles use their own ids */
export const LOCAL_WAVE_STYLE_PREFIX = "genre:";

export const WAVE_GENRES = [
  { id: "pop", profileGenre: "pop", query: "pop hits" },
  { id: "rock", profileGenre: "rock", query: "rock hits" },
  { id: "hiphop", profileGenre: "hip-hop", query: "hip hop hits" },
  { id: "electronic", profileGenre: "electronic", query: "electronic music" },
  { id: "indie", profileGenre: "indie", query: "indie hits" },
  { id: "jazz", profileGenre: "jazz", query: "jazz" },
  { id: "classical", profileGenre: "classical", query: "classical music" },
  { id: "country", profileGenre: "country", query: "country hits" },
  { id: "rnb", profileGenre: "rnb", query: "r&b hits" },
  { id: "latin", profileGenre: "latin", query: "latin hits" },
  { id: "lofi", profileGenre: "lofi", query: "lofi beats" },
  { id: "kpop", profileGenre: "k-pop", query: "k-pop hits" },
  { id: "metal", profileGenre: "metal", query: "metal songs" },
] as const;

export type WaveGenreId = (typeof WAVE_GENRES)[number]["id"];

/** how "Brand new" / "A fair mix" / "Old favourites" split the queue into unheard and known tracks */
export const DISCOVERY_NEW_SHARE = {
  familiar: 0.1,
  balanced: 0.5,
  fresh: 0.7,
} as const;

export type WaveDiscoverySetting = keyof typeof DISCOVERY_NEW_SHARE;

const DEFAULT_GENRES: WaveGenreId[] = [
  "pop",
  "electronic",
  "hiphop",
  "rock",
  "indie",
];

export function localWaveStyleId(genre: WaveGenreId): string {
  return LOCAL_WAVE_STYLE_PREFIX + genre;
}

export function isLocalWaveStyle(styleId: string | null | undefined): boolean {
  return (
    typeof styleId === "string" &&
    styleId.startsWith(LOCAL_WAVE_STYLE_PREFIX)
  );
}

export function waveGenre(styleId: string | null | undefined): WaveGenreId | null {
  if (!isLocalWaveStyle(styleId)) return null;
  const id = (styleId as string).slice(LOCAL_WAVE_STYLE_PREFIX.length);
  return WAVE_GENRES.some((genre) => genre.id === id)
    ? (id as WaveGenreId)
    : null;
}

/** locale key of a built-in sound label */
export function waveGenreLabelKey(genre: WaveGenreId): string {
  return "home.mySoundGenres." + genre;
}

function waveGenreForProfileGenre(profileGenre: string): WaveGenreId | null {
  const match = WAVE_GENRES.find((genre) => genre.profileGenre === profileGenre);
  return match ? match.id : null;
}

function waveGenreRow(genre: WaveGenreId) {
  return WAVE_GENRES.find((row) => row.id === genre)!;
}

function normalizeDiscovery(value: string | null | undefined): WaveDiscoverySetting {
  return value === "fresh" || value === "familiar" ? value : "balanced";
}

function entryToTrack(entry: PlayEntry): ClientTrack {
  return {
    id: entry.trackId,
    title: entry.title,
    artists: entry.artists,
    coverUrl: entry.coverUrl,
    durationMs: entry.durationMs,
    playCount: entry.plays,
    genre: entry.genres[0],
  };
}

async function searchYoutubeTracks(query: string): Promise<ClientTrack[]> {
  try {
    const hits = await searchCatalog(query, "track");
    const out: ClientTrack[] = [];
    for (const hit of hits) {
      if (hit.type !== "track") continue;
      if (typeof hit.id !== "string" || !hit.id) continue;
      out.push(toClientTrack(hit as never));
    }
    return out;
  } catch {
    return [];
  }
}

async function searchSoundcloudTracks(query: string): Promise<ClientTrack[]> {
  try {
    const hits = await searchSoundCloudTracks(query);
    return hits.map((hit) => ({
      ...toClientTrack(hit.track as never),
      plays: hit.plays,
    }));
  } catch {
    return [];
  }
}

function shuffled<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function uniqueById(tracks: ClientTrack[], blocked: Set<string>): ClientTrack[] {
  const seen = new Set<string>(blocked);
  const out: ClientTrack[] = [];
  for (const track of tracks) {
    if (!track.id || seen.has(track.id)) continue;
    seen.add(track.id);
    out.push(track);
  }
  return out;
}

export interface LocalWaveRequest {
  /** null/"auto" for the listener's taste, or "genre:<id>" for a picked sound */
  style?: string | null;
  discovery?: string | null;
  exclude?: string[];
  k?: number;
}

/**
 * Builds a My Sound queue on the device when the recommendation service is
 * unreachable or has no taste data yet. Familiar tracks are the ones the
 * listening profile has heard; new tracks come from catalog searches for the
 * chosen sound (or the listener's top sounds and artists) and the charts.
 * Discovery decides the split: Old favourites ~10% new, A fair mix half,
 * Brand new ~70% new. With no history every track is new and the queue still
 * plays the chosen sound; with no chart or no search results it returns [].
 */
export async function buildLocalWave(
  request: LocalWaveRequest = {},
): Promise<ClientTrack[]> {
  const limit = Math.max(1, Math.min(request.k ?? 20, 50));
  const excluded = new Set(request.exclude ?? []);
  const discovery = normalizeDiscovery(request.discovery);
  const newShare = DISCOVERY_NEW_SHARE[discovery];
  const pickedGenre = waveGenre(request.style);
  const profile = listeningProfile.getSummary();
  const data = listeningProfile.getData();
  const allEntries = Object.values(data.entries);
  const heardIds = new Set(allEntries.map((entry) => entry.trackId));
  const hasTaste =
    !profile.coldStart &&
    (profile.topGenres.length > 0 || profile.topArtists.length > 0);

  let genreIds: WaveGenreId[] = [];
  let artistQueries: string[] = [];
  if (pickedGenre) {
    genreIds = [pickedGenre];
  } else if (hasTaste) {
    genreIds = profile.topGenres
      .slice(0, 2)
      .map((entry) => waveGenreForProfileGenre(entry.genre))
      .filter((id): id is WaveGenreId => id !== null);
    artistQueries = profile.topArtists
      .slice(0, 2)
      .map((artist) => artist.name.trim())
      .filter((name) => name.length > 0);
    if (genreIds.length === 0 && artistQueries.length === 0) {
      genreIds = DEFAULT_GENRES.slice();
    }
  } else {
    genreIds = DEFAULT_GENRES.slice();
  }

  // old favourites: what the listener has heard, best-loved first
  const profileGenres: string[] = genreIds.map(
    (id) => waveGenreRow(id).profileGenre,
  );
  let heard = allEntries.filter((entry) => !excluded.has(entry.trackId));
  if (pickedGenre) {
    const pickedProfileGenre = profileGenres[0] ?? "";
    const matching = heard.filter((entry) =>
      entry.genres.includes(pickedProfileGenre),
    );
    if (matching.length > 0) heard = matching;
  } else if (profileGenres.length > 0) {
    const matching = heard.filter((entry) =>
      entry.genres.some((genre) => profileGenres.includes(genre)),
    );
    if (matching.length > 0) heard = matching;
  }
  const familiarPool = uniqueById(
    [...heard]
      .sort(
        (a, b) =>
          b.scoreSum + b.plays * 5 - (a.scoreSum + a.plays * 5),
      )
      .map(entryToTrack),
    new Set(),
  );

  // new discoveries: searches for the picked sound or the listener's taste
  const genreQueries = genreIds.map((id) => waveGenreRow(id).query);
  const queries = [...new Set([...genreQueries, ...artistQueries])];
  const chartCountry = resolveChartCountry(useChartCountryStore.getState().country);
  const [searchResults, chartTracks] = await Promise.all([
    Promise.all(
      queries.flatMap((query) => [
        searchYoutubeTracks(query),
        searchSoundcloudTracks(query),
      ]),
    ),
    fetchChartTracks(chartCountry, undefined, limit * 2).catch(
      () => [] as ClientTrack[],
    ),
  ]);
  const searched = searchResults.flat();
  const newPool = uniqueById(
    shuffled(uniqueById([...searched, ...chartTracks], new Set())),
    new Set([...excluded, ...heardIds]),
  );
  if (newPool.length === 0) {
    // nothing unheard matched: let searches play even if the profile knows them
    for (const track of searched) {
      if (!track.id || excluded.has(track.id)) continue;
      if (!heardIds.has(track.id) || pickedGenre) {
        newPool.push(track);
      }
    }
  }

  // interleave the two pools so the new share is spread through the queue
  const wantNew = Math.round(limit * newShare);
  const out: ClientTrack[] = [];
  const used = new Set<string>(excluded);
  let newIndex = 0;
  let familiarIndex = 0;
  for (let slot = 0; slot < limit; slot += 1) {
    const wantsNew =
      Math.floor(((slot + 1) * wantNew) / limit) >
      Math.floor((slot * wantNew) / limit);
    const takeNewFirst = wantsNew ? newIndex < newPool.length : newIndex >= newPool.length;
    const pool = takeNewFirst ? newPool : familiarPool;
    const other = takeNewFirst ? familiarPool : newPool;
    let track: ClientTrack | undefined;
    if (takeNewFirst) {
      while (newIndex < newPool.length && used.has(newPool[newIndex].id)) newIndex += 1;
      track = newPool[newIndex];
      if (track) newIndex += 1;
    } else {
      while (familiarIndex < familiarPool.length && used.has(familiarPool[familiarIndex].id)) familiarIndex += 1;
      track = familiarPool[familiarIndex];
      if (track) familiarIndex += 1;
    }
    if (!track) {
      const fallbackIndex = takeNewFirst ? familiarIndex : newIndex;
      track = other[fallbackIndex];
      if (track) {
        if (takeNewFirst) familiarIndex += 1;
        else newIndex += 1;
      }
    }
    if (!track || used.has(track.id)) continue;
    used.add(track.id);
    out.push(track);
  }
  return out;
}
