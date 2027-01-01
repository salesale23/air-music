import { api } from "@/shared/api";

/** names already looked up: a hit gives the artist id, a miss is remembered as null */
const resolvedArtistIds = new Map<string, string | null>();
const pendingArtistIds = new Map<string, Promise<string | null>>();

export function isArtistId(id: string | undefined): id is string {
  return Boolean(id && id !== "unknown");
}

function normalizeArtistName(name: string): string {
  return name.normalize("NFKC").trim().toLocaleLowerCase();
}

async function searchArtistId(name: string): Promise<string | null> {
  const response = await api.search(name, "artist");
  const wanted = normalizeArtistName(name);
  const artists = response.items.filter((item) => item.type === "artist");
  const exact = artists.find(
    (artist) => normalizeArtistName(artist.name) === wanted,
  );
  const match = exact ?? artists[0];
  if (!match || !isArtistId(match.id)) return null;
  return match.id;
}

export function cachedArtistIdByName(name: string): string | null | undefined {
  return resolvedArtistIds.get(normalizeArtistName(name));
}

/** one lookup per name at a time; its answer is remembered, misses included */
async function lookupArtistId(
  name: string,
  key: string,
): Promise<string | null> {
  try {
    const id = await searchArtistId(name);
    resolvedArtistIds.set(key, id);
    return id;
  } catch {
    return null;
  } finally {
    pendingArtistIds.delete(key);
  }
}

export function resolveArtistIdByName(name: string): Promise<string | null> {
  const key = normalizeArtistName(name);
  if (!key) return Promise.resolve(null);
  const known = resolvedArtistIds.get(key);
  if (known !== undefined) return Promise.resolve(known);
  const inFlight = pendingArtistIds.get(key);
  if (inFlight) return inFlight;

  const request = lookupArtistId(name, key);
  pendingArtistIds.set(key, request);
  return request;
}
