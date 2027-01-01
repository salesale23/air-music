import { create } from "zustand";
import {
  api,
  getAuthSession,
  type HiddenItem,
  type HiddenKind,
} from "@/shared/api";

type HideableTrack = {
  id: string;
  title: string;
  artist: string;
  durationMs?: number;
  coverUrl?: string;
};

interface HiddenState {
  userId: string | null;
  items: HiddenItem[];
  sync: (userId: string | null) => Promise<void>;
  hide: (kind: HiddenKind, track: HideableTrack) => Promise<HiddenItem>;
  restore: (id: string) => Promise<void>;
}

/** Trailing version-tags stripped from titles when matching hidden items ("… (sped up)"). */
const VERSION_TAGS =
  /(?<![\p{L}\p{N}])(slowed|sped up|speed up|reverb|remix|edit|version|extended|instrumental|acoustic|live|remaster(ed)?|prod\.?|feat\.?|ft\.?)(?![\p{L}\p{N}]).*$/u;

export function firstArtist(artists: string): string {
  return artists.split(", ")[0]?.trim() ?? "";
}

function artistKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/#\d+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

/** Artists credited in the title itself ("Song - Artist", "Song feat. X"). */
function creditedInTitle(title: string): string[] {
  const parts = title.split(/\s[-–—]\s/u);
  return parts.length > 1
    ? parts[0]!.split(/,|&|\+|\sx\s|\sand\s|\sfeat\.?\s|\sft\.?\s/iu)
    : [];
}

function songKey(title: string, artist: string): string | null {
  const cleaned = title
    .toLowerCase()
    .replace(/[([{].*?[)\]}]/gu, " ")
    .replace(VERSION_TAGS, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  if (!cleaned) return null;
  const primary = artist.toLowerCase().split(/[,&]| x | feat/u)[0]!.trim();
  return `${primary}|${cleaned}`;
}

function initialUserId(): string | null {
  try {
    return getAuthSession()?.user?.id ?? null;
  } catch {
    return null;
  }
}

const bootUserId = initialUserId();

export const useHiddenStore = create<HiddenState>((set, get) => ({
  userId: bootUserId,
  items: [],
  sync: async (userId) => {
    if (!userId) {
      set({ userId: null, items: [] });
      return;
    }
    if (get().userId !== userId) set({ userId, items: [] });
    const items = await api.listHidden();
    if (get().userId === userId) set({ items });
  },
  hide: async (kind, track) => {
    const item = await api.hideFromRecommendations(kind, track);
    set((state) => ({
      items: [item, ...state.items.filter((other) => other.id !== item.id)],
    }));
    return item;
  },
  restore: async (id) => {
    const before = get().items;
    set({ items: before.filter((item) => item.id !== id) });
    try {
      await api.unhideFromRecommendations(id);
    } catch {
      set({ items: before });
    }
  },
}));

export function isHiddenTrack(
  track: { id: string; title: string; artists: string },
  items: HiddenItem[] = useHiddenStore.getState().items,
): boolean {
  if (items.length === 0) return false;
  const artist = firstArtist(track.artists);
  const song = songKey(track.title, artist);
  const names = [
    ...track.artists.split(", "),
    ...creditedInTitle(track.title),
  ].map(artistKey);
  return items.some((item) => {
    const hiddenArtist = item.track.artists[0]?.name ?? "";
    if (item.kind === "artist") return names.includes(artistKey(hiddenArtist));
    if (item.track.id === track.id) return true;
    return song !== null && songKey(item.track.title, hiddenArtist) === song;
  });
}

// Boot sync lives at the end of the module: the session id above is read once.
void useHiddenStore
  .getState()
  .sync(bootUserId)
  .catch(() => undefined);