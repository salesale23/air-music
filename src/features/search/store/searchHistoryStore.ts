import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { debouncedStorage } from "@/shared/utils/storage";

export type SearchHistoryItemType =
  "track" | "artist" | "album" | "playlist" | "profile" | "query";

export interface SearchHistoryItem {
  id: string;
  type: SearchHistoryItemType;
  title: string;
  subtitle?: string;
  coverUrl?: string;
  explicit?: boolean;
  duration?: string;
  durationMs?: number;
  itemData?: any;
  timestamp: number;
}

export interface SearchHistoryState {
  items: SearchHistoryItem[];
  addItem: (item: Omit<SearchHistoryItem, "timestamp">) => void;
  removeItem: (id: string) => void;
  clearHistory: () => void;
}

const STORAGE_KEY = "air_search_history";
const HISTORY_LIMIT = 30;
const QUERY_KIND: SearchHistoryItemType = "query";

interface IncomingEntry {
  id: string;
  type: SearchHistoryItemType;
  title: string;
}

const foldTitle = (value: string) => value.trim().toLowerCase();

// Decides whether the incoming entry replaces an existing one. Two plain
// queries compare by trimmed, case-folded title; every other kind compares id.
function conflictsWith(existing: SearchHistoryItem, incoming: IncomingEntry) {
  if (existing.type === QUERY_KIND && incoming.type === QUERY_KIND) {
    return foldTitle(existing.title) === foldTitle(incoming.title);
  }
  return existing.id === incoming.id;
}

function pushEntry(items: SearchHistoryItem[], incoming: IncomingEntry) {
  const kept = items.filter((entry) => !conflictsWith(entry, incoming));
  const added: SearchHistoryItem = { ...incoming, timestamp: Date.now() };
  return [added, ...kept].slice(0, HISTORY_LIMIT);
}

const persistedOptions = {
  name: STORAGE_KEY,
  storage: createJSONStorage(() => debouncedStorage),
};

export const useSearchHistoryStore = create<SearchHistoryState>()(
  persist(
    (set) => ({
      items: [],
      addItem: (entry) =>
        set((state) => ({ items: pushEntry(state.items, entry) })),
      removeItem: (id) =>
        set((state) => ({
          items: state.items.filter((entry) => entry.id !== id),
        })),
      clearHistory: () => set({ items: [] }),
    }),
    persistedOptions,
  ),
);
