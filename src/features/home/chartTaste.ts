import type { Track } from "@/shared/types";
import {
  genresForTrack,
  type ProfileSummary,
} from "./listeningProfile";

/** heading "Climbing the charts": chart tracks from the listener's country, nudged toward their taste */
const GENRE_WEIGHTS = [46, 34, 26, 16, 10];
/** at most this share of the section comes from outside the listener's country chart */
const MAX_WORLD_SHARE = 1 / 3;

function dedupe(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const track of tracks) {
    if (!track.id || seen.has(track.id)) continue;
    seen.add(track.id);
    out.push(track);
  }
  return out;
}

/**
 * Blends the country chart with the worldwide chart for the "Climbing the
 * charts" section. With listening history, tracks in the listener's top
 * genres and from their top artists (including international acts that only
 * appear on the worldwide chart) rise, and worldwide entries are capped so the
 * section still reflects the listener's country. With no history (or a failed
 * chart) the plain country list leads and worldwide fills whatever is missing.
 */
export function arrangeChartForTaste(
  countryChart: Track[],
  worldChart: Track[],
  profile: ProfileSummary | null | undefined,
  limit: number,
): Track[] {
  if (limit <= 0) return [];
  const country = dedupe(countryChart);
  const countryIds = new Set(country.map((track) => track.id));
  const world = dedupe(worldChart).filter((track) => !countryIds.has(track.id));

  const topGenres = profile?.topGenres ?? [];
  const topArtists = profile?.topArtists ?? [];
  const coldStart =
    !profile ||
    profile.coldStart ||
    (topGenres.length === 0 && topArtists.length === 0);
  if (coldStart) {
    return dedupe([...country, ...world]).slice(0, limit);
  }

  const genreWeights = new Map(
    topGenres
      .slice(0, GENRE_WEIGHTS.length)
      .map((entry, index) => [entry.genre, GENRE_WEIGHTS[index]]),
  );
  const artistNames = topArtists
    .map((artist) => artist.name.trim().toLowerCase())
    .filter((name) => name.length >= 2);

  type Ranked = {
    track: Track;
    world: boolean;
    score: number;
    order: number;
  };
  const rank = (tracks: Track[], isWorld: boolean, base: number): Ranked[] =>
    tracks.map((track, index) => {
      let score = base - index * 0.6;
      const genres = genresForTrack(track);
      let genreBoost = 0;
      for (const genre of genres) {
        genreBoost = Math.max(genreBoost, genreWeights.get(genre) ?? 0);
      }
      score += genreBoost;
      const artists = track.artists.toLowerCase();
      if (artistNames.some((name) => artists.includes(name))) {
        score += 42;
      }
      return { track, world: isWorld, score, order: index };
    });

  const ranked = [
    ...rank(country, false, 120),
    ...rank(world, true, 70),
  ].sort(
    (a, b) =>
      b.score - a.score ||
      Number(a.world) - Number(b.world) ||
      a.order - b.order,
  );

  const worldQuota = Math.max(1, Math.floor(limit * MAX_WORLD_SHARE));
  const picked: Track[] = [];
  const pickedIds = new Set<string>();
  const deferredWorld: Track[] = [];
  for (const row of ranked) {
    if (picked.length >= limit) break;
    if (pickedIds.has(row.track.id)) continue;
    if (row.world && picked.filter((t) => !countryIds.has(t.id)).length >= worldQuota) {
      deferredWorld.push(row.track);
      continue;
    }
    picked.push(row.track);
    pickedIds.add(row.track.id);
  }
  // country chart too short: top up from the rest of the worldwide chart
  for (const track of [...deferredWorld, ...world, ...country]) {
    if (picked.length >= limit) break;
    if (pickedIds.has(track.id)) continue;
    picked.push(track);
    pickedIds.add(track.id);
  }
  return picked;
}
