import { searchCatalog } from "@/shared/youtube";
import { searchSoundCloudTracks } from "@/shared/media/soundcloud";
import { toClientTrack } from "@/shared/api/track";
import { fetchYouTubeMusicCharts } from "@/shared/data/trendingBrowse";
import {
  listeningProfile,
  genresForTrack,
  type ArtistAffinity,
  type GenreAffinity,
  type ProfileSummary,
  type TrackPlayEntry,
} from "./listeningProfile";
import type { Track } from "@/shared/types";

export type FeedSectionKind =
  "recommended" | "new-releases" | "deep-cuts" | "trending";

export interface FeedSection {
  kind: FeedSectionKind;
  titleKey: string;
  subtitleKey?: string;
  tracks: Track[];
}

export interface HomeFeed {
  mode: "cold-start" | "personalized";
  topGenres: string[];
  topArtists: string[];
  sections: FeedSection[];
  trending: Track[];
  recentEntries: TrackPlayEntry[];
}

type SourceDeps = {
  fetchCharts(): Promise<Track[]>;
  searchYouTube(query: string): Promise<Track[]>;
  searchSoundCloud(query: string): Promise<Track[]>;
  fetchArtistTopSongs(artistId: string): Promise<Track[]>;
  fetchRadio(seedTrackId: string): Promise<Track[]>;
};

type CatalogHit = { type: string; [k: string]: unknown };

const SECTION_LIMIT = 18;

/** a catalog search hit as a queue-ready track, unless it is not a playable track */
function playableFromCatalog(hit: CatalogHit): Track | null {
  if (hit.type !== "track") return null;
  if (typeof hit.id !== "string" || !hit.id) return null;
  return toClientTrack(hit as never);
}

async function searchYoutubeDefault(query: string): Promise<Track[]> {
  const hits = await searchCatalog(query, "track").catch(() => []);
  const playable: Track[] = [];
  for (const hit of hits) {
    const track = playableFromCatalog(hit as never);
    if (track) playable.push(track);
  }
  return playable;
}

async function searchSoundcloudDefault(query: string): Promise<Track[]> {
  const hits = await searchSoundCloudTracks(query).catch(() => []);
  return hits.map((hit) => ({
    ...toClientTrack(hit.track as never),
    plays: hit.plays,
  }));
}

const defaultDeps: SourceDeps = {
  fetchCharts: () => fetchYouTubeMusicCharts(),
  searchYouTube: searchYoutubeDefault,
  searchSoundCloud: searchSoundcloudDefault,
  fetchArtistTopSongs: async () => [],
  fetchRadio: async () => [],
};

/** keeps the first track for each id, dropping entries without one */
function uniqueTracks(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    if (!track.id || seen.has(track.id)) return false;
    seen.add(track.id);
    return true;
  });
}

/** the genre a search phrase points at, when it points at one */
function genreHintForQuery(query: string): string | undefined {
  const probe: Track = {
    id: "",
    title: "",
    artists: query,
    coverUrl: "",
    durationMs: 0,
    playCount: 0,
  };
  return genresForTrack(probe)[0];
}

function attachQueryGenre(tracks: Track[], query: string): Track[] {
  const hint = genreHintForQuery(query);
  return tracks.map((track) => ({ ...track, genre: track.genre ?? hint }));
}

/** runs one source and treats any failure as an empty result */
async function attempt<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch {
    return fallback;
  }
}

async function collectForQuery(
  query: string,
  deps: SourceDeps,
): Promise<Track[]> {
  const [fromYoutube, fromSoundcloud] = await Promise.all([
    attempt(() => deps.searchYouTube(query), [] as Track[]),
    attempt(() => deps.searchSoundCloud(query), [] as Track[]),
  ]);
  return uniqueTracks([
    ...attachQueryGenre(fromYoutube, query),
    ...attachQueryGenre(fromSoundcloud, query),
  ]);
}

function matchesGenres(track: Track, genres: string[]): boolean {
  if (genres.length === 0) return true;
  const own = genresForTrack(track);
  return own.some((genre) => genres.includes(genre));
}

/** higher when the track sits in the listener's top genres and with artists they play */
function recommendationScore(track: Track, profile: ProfileSummary): number {
  const genres = genresForTrack(track);
  let score = 0;
  const topGenres = profile.topGenres.slice(0, 3);
  for (let index = 0; index < topGenres.length; index += 1) {
    if (genres.includes(topGenres[index].genre)) {
      score += (3 - index) * 10;
    }
  }
  const artistKey = track.artists.toLowerCase();
  if (profile.topArtists.some((artist) => artistKey.includes(artist.key))) {
    score += 15;
  }
  if (profile.recentTrackIds.includes(track.id)) score -= 50;
  return score + Math.min(5, Math.log10((track.plays ?? 0) + 1));
}

/** lower-play tracks in the top genres that the listener has not heard yet */
function pickDeepTracks(
  candidates: Track[],
  profile: ProfileSummary,
  alreadySeen: Set<string>,
): Track[] {
  const topGenres = profile.topGenres.slice(0, 3).map((entry) => entry.genre);
  const ranked: Array<{ track: Track; score: number }> = [];
  for (const track of candidates) {
    if (alreadySeen.has(track.id) || !matchesGenres(track, topGenres)) continue;
    const popularity = Math.min(8, Math.log10((track.plays ?? 0) + 1));
    ranked.push({
      track,
      score: recommendationScore(track, profile) - popularity,
    });
  }
  ranked.sort((a, b) => b.score - a.score);
  return ranked.slice(0, SECTION_LIMIT).map((row) => row.track);
}

function topUpToLimit(
  tracks: Track[],
  fallback: Track[],
  limit: number,
  seen?: Set<string>,
): Track[] {
  const out = uniqueTracks(tracks).slice(0, limit);
  const included = new Set(out.map((track) => track.id));
  for (const track of fallback) {
    if (out.length >= limit) break;
    if (included.has(track.id) || seen?.has(track.id)) continue;
    out.push(track);
    included.add(track.id);
  }
  return out;
}

export function buildColdStartFeed(
  trending: Track[],
  recentEntries: TrackPlayEntry[],
): HomeFeed {
  const top = trending.slice(0, SECTION_LIMIT);
  return {
    mode: "cold-start",
    topGenres: [],
    topArtists: [],
    sections: [
      { kind: "trending", titleKey: "home.whatEveryonesOn", tracks: top },
    ],
    trending: top,
    recentEntries,
  };
}

const SECTION_SPECS: Array<{
  kind: FeedSectionKind;
  titleKey: string;
  subtitleKey: string;
}> = [
  {
    kind: "recommended",
    titleKey: "home.recommendedForYou",
    subtitleKey: "home.recommendedForYouSubtitle",
  },
  {
    kind: "new-releases",
    titleKey: "home.newReleases",
    subtitleKey: "home.newReleasesSubtitle",
  },
  {
    kind: "deep-cuts",
    titleKey: "home.deepCuts",
    subtitleKey: "home.deepCutsSubtitle",
  },
];

export function buildSections(
  profile: ProfileSummary,
  pools: { recommended: Track[]; newReleases: Track[]; deepCuts: Track[] },
  trending: Track[],
): FeedSection[] {
  const seen = new Set<string>();
  const takeFresh = (tracks: Track[]): Track[] => {
    const fresh: Track[] = [];
    for (const track of tracks) {
      if (!seen.has(track.id)) fresh.push(track);
    }
    for (const track of fresh) seen.add(track.id);
    return fresh;
  };
  const topGenres = profile.topGenres.slice(0, 3).map((entry) => entry.genre);
  const genreFill = () =>
    trending.filter((track) => matchesGenres(track, topGenres));

  const recommendedCandidates = uniqueTracks(pools.recommended)
    .filter((track) => !profile.recentTrackIds.includes(track.id))
    .sort(
      (a, b) =>
        recommendationScore(b, profile) - recommendationScore(a, profile),
    );
  const recommended = takeFresh(
    topUpToLimit(recommendedCandidates, genreFill(), SECTION_LIMIT, seen),
  );
  const newReleases = takeFresh(
    topUpToLimit(pools.newReleases, trending, SECTION_LIMIT, seen),
  );
  const deepCuts = takeFresh(
    topUpToLimit(
      pickDeepTracks(pools.deepCuts, profile, seen),
      genreFill(),
      SECTION_LIMIT,
      seen,
    ),
  );

  const picked: Track[][] = [recommended, newReleases, deepCuts];
  const sections: FeedSection[] = [];
  SECTION_SPECS.forEach((spec, index) => {
    const tracks = picked[index];
    if (tracks.length) sections.push({ ...spec, tracks });
  });
  return sections;
}

let sharedFeed: { key: string; promise: Promise<HomeFeed> } | null = null;

/**
 * Single shared load per profile version. Home mounts several hooks that all
 * need the feed; without this each one fetched charts+searches again under a
 * different cache key, delaying first paint. Callers (and prefetch) all await
 * the same promise. An explicit deps argument (tests) bypasses sharing.
 */
export function loadHomeFeed(
  profile: ProfileSummary = listeningProfile.getSummary(),
  deps: SourceDeps = defaultDeps,
): Promise<HomeFeed> {
  if (deps !== defaultDeps) return fetchHomeFeed(profile, deps);
  const key = listeningProfile.getVersionSnapshot();
  const running = sharedFeed;
  if (running && running.key === key) return running.promise;
  const promise = fetchHomeFeed(profile, deps).finally(() => {
    if (sharedFeed?.key === key) sharedFeed = null;
  });
  sharedFeed = { key, promise };
  return promise;
}

/** Kicks off the shared feed load during splash/boot so Home data is warm. */
export function prefetchHomeFeed(): Promise<HomeFeed> {
  return loadHomeFeed();
}

/** the artist's top songs by id when the key looks like one, plus a search by name */
async function artistCandidates(
  artist: ArtistAffinity,
  deps: SourceDeps,
): Promise<Track[]> {
  const keyLooksLikeId =
    Boolean(artist.key) && artist.key !== artist.name.toLowerCase();
  const byId = keyLooksLikeId
    ? await attempt(() => deps.fetchArtistTopSongs(artist.key), [] as Track[])
    : [];
  const byName = await attempt(
    () => deps.searchYouTube(artist.name),
    [] as Track[],
  );
  return [...byId, ...byName];
}

async function fetchHomeFeed(
  profile: ProfileSummary = listeningProfile.getSummary(),
  deps: SourceDeps = defaultDeps,
): Promise<HomeFeed> {
  const reportTiming = (stage: string, startedAt: number) => {
    // dev-only timing so the slow step is visible in DevTools console
    if (import.meta.env.DEV) {
      console.log(
        "[Home:feed]",
        stage,
        Math.round(performance.now() - startedAt),
        "ms",
      );
    }
  };
  const startedAt = performance.now();
  const topGenres: GenreAffinity[] = profile.topGenres.slice(0, 3);
  const queries = profile.coldStart
    ? []
    : [
        ...topGenres.map((entry) => entry.genre),
        ...profile.topArtists.slice(0, 2).map((artist) => artist.name),
      ];

  // ONE parallel round: charts + all genre/artist searches + top-artist
  // searches fire together (bounded by the slowest single call, ~12s YT
  // timeout worst case) instead of three sequential rounds.
  const chartJob = attempt(() => deps.fetchCharts(), [] as Track[]);
  const searchJobs = queries.map((query) => collectForQuery(query, deps));
  const artistJobs = profile.topArtists
    .slice(0, 3)
    .map((artist) => artistCandidates(artist, deps));
  const results = await Promise.all([chartJob, ...searchJobs, ...artistJobs]);
  const trending = results[0] ?? [];
  reportTiming("charts+searches", startedAt);
  if (profile.coldStart) {
    return buildColdStartFeed(trending, profile.recentEntries);
  }

  const poolStart = 1 + queries.length;
  const pools = results.slice(1, poolStart);
  const all = uniqueTracks(pools.flat());
  const artistPool = uniqueTracks(results.slice(poolStart).flat());

  const newReleasesPool = uniqueTracks([...artistPool, ...all]);
  const deepPool = uniqueTracks([...all, ...trending]);
  const sections = buildSections(
    profile,
    { recommended: all, newReleases: newReleasesPool, deepCuts: deepPool },
    trending,
  );
  reportTiming("total", startedAt);

  return {
    mode: "personalized",
    topGenres: topGenres.map((entry) => entry.genre),
    topArtists: profile.topArtists.slice(0, 3).map((artist) => artist.name),
    sections: sections.length
      ? sections
      : buildColdStartFeed(trending, profile.recentEntries).sections,
    trending: trending.slice(0, SECTION_LIMIT),
    recentEntries: profile.recentEntries,
  };
}

/** Screen-cache key shared by every hook that reads the feed. */
export function homeFeedCacheKey(): string {
  return "home:feed:full:" + listeningProfile.getVersionSnapshot();
}

export function useHomeFeedVersion(): string {
  return listeningProfile.getVersionSnapshot();
}
