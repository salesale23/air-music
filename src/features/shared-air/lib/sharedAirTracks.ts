import { toContractTrack } from "@/shared/api/track";
import { isLocalTrackId } from "@/shared/media/local";
import type { Track, TrackArtist } from "@/shared/types";
import type { PlayerStatus } from "@/features/player/store/playerStore";
import type { SharedAirTrack } from "@/../electron/shared-air-protocol";

const MAX_DURATION_MS = 86_400_000;
const MAX_URL_LENGTH = 1000;
const HTTPS_URL = /^https:\/\/\S+$/i;

/** the host stops listing songs past this many, as the host rules do */
export const MAX_PUBLISHED_UP_NEXT = 50;

/** a queue row the host tagged with the Shared Air item id of the guest who added it */
export type SharedAirQueueTrack = Track & { sharedAirItemId?: string };

/** the shape of a cover as it arrives, before it is checked for sharing */
interface CoverFields {
  url?: string | null;
  width?: number | null;
  height?: number | null;
}

/** the Shared Air item id a queue row carries, if any */
export function sharedAirItemIdOf(
  track: Track | null | undefined,
): string | null {
  if (!track) return null;
  const id = (track as SharedAirQueueTrack).sharedAirItemId;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/** keeps a cover only when it is a short https link, filling in missing dimensions */
function shareableCover(
  cover: CoverFields | null | undefined,
): { url: string; width: number | null; height: number | null } | null {
  const url = cover?.url?.trim() ?? "";
  if (!HTTPS_URL.test(url) || url.length > MAX_URL_LENGTH) return null;
  return {
    url,
    width: cover?.width ?? null,
    height: cover?.height ?? null,
  };
}

/** rounds a finite duration that fits a day, dropping anything else */
function shareableDuration(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < 0 || value > MAX_DURATION_MS) return null;
  return Math.round(value);
}

/**
 * The client Track -> the catalogue-only song that travels between Airs.
 * Local files and anything without a title give null: only catalogue songs can be shared.
 */
export function toSharedAirTrack(
  track: Track | null | undefined,
): SharedAirTrack | null {
  if (!track || !track.id || isLocalTrackId(track.id)) return null;
  const contract = toContractTrack(track);
  if (!contract) return null;
  const shared: SharedAirTrack = {
    id: contract.id,
    title: contract.title,
    artists: contract.artists.map((artist) => ({
      id: artist.id ?? null,
      name: artist.name,
    })),
    durationMs: shareableDuration(contract.durationMs),
    cover: shareableCover(contract.cover),
  };
  if (contract.explicit === true) shared.explicit = true;
  const variant = track.audioVariant;
  if (variant === "music-video" || variant === "premium-only") {
    shared.audioVariant = variant;
  }
  return shared;
}

/**
 * A song from the host -> a playable queue row on the host's device.
 * `itemId` tags the row so the window can find it again for publish and remove.
 */
export function fromSharedAirTrack(
  source: SharedAirTrack,
  itemId?: string | null,
): SharedAirQueueTrack {
  const artistList: TrackArtist[] = source.artists.map((artist) => ({
    id: artist.id ?? "",
    name: artist.name,
  }));
  const namedArtist = artistList.find((artist) => artist.id);
  const row: SharedAirQueueTrack = {
    id: source.id,
    title: source.title,
    artists: artistList.map((artist) => artist.name).join(", "),
    coverUrl: source.cover?.url ?? "",
    durationMs: source.durationMs ?? 0,
    playCount: 0,
  };
  if (namedArtist) row.artistId = namedArtist.id;
  if (artistList.length > 0) row.artistList = artistList;
  if (source.explicit) row.explicit = true;
  if (source.audioVariant) row.audioVariant = source.audioVariant;
  if (itemId) row.sharedAirItemId = itemId;
  return row;
}

/** the parts of the player's state a snapshot is built from */
export interface SharedAirPlayerSnapshot {
  status: PlayerStatus;
  positionMs: number;
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
}

export interface SharedAirPublishPayload {
  playing: boolean;
  positionMs: number;
  current: SharedAirTrack | null;
  upNext: Array<{ itemId: string | null; track: SharedAirTrack }>;
}

/**
 * What the host tells everyone: what is playing, and the queue after it.
 * A row keeps its item id only while the host still has it on record as added
 * by a guest, so a guest can never claim a song the host added.
 */
export function buildSharedAirPublish(
  player: SharedAirPlayerSnapshot,
  ownedIds: ReadonlySet<string>,
): SharedAirPublishPayload {
  const upNext: SharedAirPublishPayload["upNext"] = [];
  const firstIndex = Math.max(0, player.currentIndex + 1);
  for (let index = firstIndex; index < player.queue.length; index += 1) {
    if (upNext.length >= MAX_PUBLISHED_UP_NEXT) break;
    const item = player.queue[index];
    const track = toSharedAirTrack(item);
    if (!track) continue;
    const tagged = sharedAirItemIdOf(item);
    const owned = Boolean(tagged && ownedIds.has(tagged));
    upNext.push({ itemId: owned ? tagged : null, track });
  }
  return {
    playing: player.status === "playing",
    positionMs: Math.max(0, Math.round(player.positionMs)),
    current: toSharedAirTrack(player.currentTrack),
    upNext,
  };
}
