import type { Track } from "@/shared/types";

export const PLAYLIST_CONTEXT_PREFIX = "playlist:" as const;
export const SHUFFLE_WINDOW = 100 as const;
export const SHUFFLE_REFILL_AT = 25 as const;
export const SHUFFLE_REFILL_CHUNK = 50 as const;

export interface PlaylistSource {
  context: string;
  tracks: Track[];
  shuffle: LazyShuffle | null;
}

export class LazyShuffle {
  private slots: Uint32Array;
  private total: number;
  private cursor = 0;

  constructor(total: number, first?: number) {
    this.total = total;
    this.slots = new Uint32Array(Math.max(1, total));
    for (let index = 0; index < total; index++) this.slots[index] = index;
    const seedIsValid = first !== undefined && first >= 0 && first < total;
    if (seedIsValid) {
      const seedSlot = this.slots[first];
      this.slots[first] = this.slots[0];
      this.slots[0] = seedSlot;
      this.cursor = 1;
    }
  }

  public get remaining(): number {
    return this.total - this.cursor;
  }

  public draw(count: number, random: () => number = Math.random): number[] {
    const chosen: number[] = [];
    const { slots, total } = this;
    while (chosen.length < count && this.cursor < total) {
      const slot = this.cursor;
      const partner = slot + Math.floor(random() * (total - slot));
      const held = slots[partner];
      slots[partner] = slots[slot];
      slots[slot] = held;
      chosen.push(held);
      this.cursor += 1;
    }
    return chosen;
  }

  public grow(added: number): void {
    if (added <= 0) return;
    const nextTotal = this.total + added;
    if (nextTotal > this.slots.length) {
      const twice = this.slots.length * 2;
      const resized = new Uint32Array(Math.max(nextTotal, twice));
      resized.set(this.slots.subarray(0, this.total));
      this.slots = resized;
    }
    for (let index = this.total; index < nextTotal; index++) {
      this.slots[index] = index;
    }
    this.total = nextTotal;
  }
}

export const isPlaylistContext = (
  context: string | null | undefined,
): context is string =>
  typeof context === "string" && context.startsWith(PLAYLIST_CONTEXT_PREFIX);

export const sourceIndexOf = (source: PlaylistSource, track: Track): number => {
  const direct = source.tracks.indexOf(track);
  if (direct >= 0) return direct;
  const { id } = track;
  return source.tracks.findIndex((item) => item.id === id);
};

export const drawShuffled = (
  source: PlaylistSource,
  count: number,
): Track[] => {
  const shuffle = source.shuffle;
  if (!shuffle) return [];
  const indices = shuffle.draw(count);
  const tracks = source.tracks;
  return indices.map((index) => tracks[index]);
};

export const mergeLoadedTracks = (
  source: PlaylistSource,
  loaded: Track[],
): Track[] => {
  const knownIds = new Set(source.tracks.map((track) => track.id));
  const fresh = loaded.filter((track) => !knownIds.has(track.id));
  if (fresh.length === 0) return fresh;
  source.tracks = source.tracks.concat(fresh);
  source.shuffle?.grow(fresh.length);
  return fresh;
};
