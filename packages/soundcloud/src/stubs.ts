import { asArray, asRecord, type JsonRecord } from "@air/shared/json";
import { rethrowIfAborted } from "@air/shared/abort";
import type { SoundCloudApi } from "./api";

const STUB_BATCH = 50;

function bareTrackIds(rawTracks: JsonRecord[]): number[] {
  const ids: number[] = [];
  for (const track of rawTracks) {
    if (typeof track.id === "number" && typeof track.title !== "string") ids.push(track.id);
  }
  return ids;
}

async function loadChunk(
  api: SoundCloudApi,
  chunkIds: number[],
  hydrated: Map<string, JsonRecord>,
  signal?: AbortSignal,
): Promise<void> {
  const response = await api.request("/tracks", { ids: chunkIds.join(",") }, { signal });
  if (!response.ok) return;
  for (const raw of asArray((await response.json()) as unknown)) {
    const track = asRecord(raw);
    if (track && typeof track.id === "number") hydrated.set(String(track.id), track);
  }
}

/**
 * Long sets list their first tracks in full and the rest as bare ids.
 * Bare ids are read back with `/tracks?ids=` (50 per request) and put in place;
 * a failed chunk keeps its stubs.
 */
export async function hydrateSoundCloudStubs(
  api: SoundCloudApi,
  rawTracks: JsonRecord[],
  signal?: AbortSignal,
): Promise<JsonRecord[]> {
  const ids = bareTrackIds(rawTracks);
  const hydrated = new Map<string, JsonRecord>();
  for (let start = 0; start < ids.length; start += STUB_BATCH) {
    try {
      await loadChunk(api, ids.slice(start, start + STUB_BATCH), hydrated, signal);
    } catch {
      rethrowIfAborted(signal);
    }
  }
  return rawTracks.map((track) =>
    typeof track.id === "number" ? (hydrated.get(String(track.id)) ?? track) : track,
  );
}