import type { SearchResult as SearchHit } from "@/shared/contracts";
import { searchRaw as queryYoutube } from "@/shared/youtube";
import { isAbortError as requestCancelled } from "@/shared/utils/abort";
import type { PlayableTrack as CatalogTrack } from "./playbackStream";

type TrackHit = Extract<SearchHit, { type: "track" }>;
type ArtistIdentity = { id?: string; name: string };

const DURATION_TOLERANCE_MS = 2_000;
const versionsByRow = new Map<string, string | null>();

const foldText = (value: string): string => {
  const normalized = value.normalize("NFKC");
  return normalized
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
};

const isChannelId = (id: string | null | undefined): id is string =>
  Boolean(id?.startsWith("UC"));

function leadArtist(track: CatalogTrack): ArtistIdentity | null {
  const listed = track.artistList?.[0];
  if (listed?.name) return { id: listed.id, name: listed.name };
  const first = track.artists.split(",")[0]?.trim();
  return first ? { name: first } : null;
}

function artistMatches(
  candidate: { id?: string | null; name: string },
  artist: ArtistIdentity,
): boolean {
  if (isChannelId(candidate.id) && isChannelId(artist.id)) {
    return candidate.id === artist.id;
  }
  return foldText(candidate.name) === foldText(artist.name);
}

function isExactVersion(
  candidate: SearchHit,
  track: CatalogTrack,
  artist: ArtistIdentity,
  rowId: string,
): candidate is TrackHit {
  if (candidate.type !== "track" || candidate.id === rowId) return false;
  if (foldText(candidate.title) !== foldText(track.title)) return false;
  const candidateMs = candidate.durationMs;
  const withinWindow =
    Boolean(candidateMs) &&
    Math.abs((candidateMs ?? 0) - track.durationMs) <= DURATION_TOLERANCE_MS;
  if (!withinWindow) return false;
  return candidate.artists.some((entry) => artistMatches(entry, artist));
}

export const clearExactSongVersions = (): void => {
  versionsByRow.clear();
};

export async function findExactSongVersion(
  track: CatalogTrack,
  rowId: string,
  signal?: AbortSignal,
): Promise<string | null> {
  if (versionsByRow.has(rowId)) return versionsByRow.get(rowId) ?? null;
  const artist = leadArtist(track);
  const title = track.title.trim();
  if (!artist || !title || track.durationMs <= 0) return null;
  try {
    const hits = await queryYoutube(`${title} ${artist.name}`, "track", signal);
    const match = hits.find((hit) => isExactVersion(hit, track, artist, rowId));
    const resolved = match?.id ?? null;
    versionsByRow.set(rowId, resolved);
    return resolved;
  } catch (failure) {
    if (requestCancelled(failure, signal)) throw failure;
    else return null;
  }
}
