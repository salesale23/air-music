import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { debouncedStorage } from "@/shared/utils/storage";

interface SidebarPrefs {
  pinnedPlaylistIds: string[];
  showCached: boolean;
  showLocal: boolean;
  pinnedOnly: boolean;
}

interface SidebarPrefsState extends SidebarPrefs {
  togglePin: (playlistId: string) => void;
  setShowCached: (show: boolean) => void;
  setShowLocal: (show: boolean) => void;
  setPinnedOnly: (pinnedOnly: boolean) => void;
}

const STORAGE_KEY = "air_sidebar_prefs_v1";
const STRING_TYPE = "string";

const DEFAULT_PREFS: SidebarPrefs = {
  pinnedPlaylistIds: [],
  showCached: true,
  showLocal: true,
  pinnedOnly: false,
};

// persisted values are untrusted: keep only well-typed fields and fall back to
// the defaults for anything else
function sanitizePersisted(
  persisted: unknown,
  current: SidebarPrefsState,
): SidebarPrefsState {
  const saved = (persisted ?? {}) as Partial<SidebarPrefs>;
  const pinnedIds = Array.isArray(saved.pinnedPlaylistIds)
    ? saved.pinnedPlaylistIds.filter(
        (id): id is string => typeof id === STRING_TYPE,
      )
    : DEFAULT_PREFS.pinnedPlaylistIds;
  return {
    ...current,
    pinnedPlaylistIds: pinnedIds,
    showCached:
      typeof saved.showCached === "boolean"
        ? saved.showCached
        : DEFAULT_PREFS.showCached,
    showLocal:
      typeof saved.showLocal === "boolean"
        ? saved.showLocal
        : DEFAULT_PREFS.showLocal,
    pinnedOnly:
      typeof saved.pinnedOnly === "boolean"
        ? saved.pinnedOnly
        : DEFAULT_PREFS.pinnedOnly,
  };
}

export const useSidebarPrefsStore = create<SidebarPrefsState>()(
  persist(
    (setState) => ({
      ...DEFAULT_PREFS,
      togglePin: (playlistId) =>
        setState((state) => {
          const alreadyPinned = state.pinnedPlaylistIds.includes(playlistId);
          return {
            pinnedPlaylistIds: alreadyPinned
              ? state.pinnedPlaylistIds.filter((id) => id !== playlistId)
              : [...state.pinnedPlaylistIds, playlistId],
          };
        }),
      setShowCached: (showCached) => setState({ showCached }),
      setShowLocal: (showLocal) => setState({ showLocal }),
      setPinnedOnly: (pinnedOnly) => setState({ pinnedOnly }),
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => debouncedStorage),
      partialize: (state): SidebarPrefs => ({
        pinnedPlaylistIds: state.pinnedPlaylistIds,
        showCached: state.showCached,
        showLocal: state.showLocal,
        pinnedOnly: state.pinnedOnly,
      }),
      merge: sanitizePersisted,
    },
  ),
);

export function pinnedFirst<T>(
  items: T[],
  pinnedIds: string[],
  idOf: (item: T) => string,
): T[] {
  if (pinnedIds.length === 0) return items;
  const pinRank = new Map(pinnedIds.map((id, index) => [id, index]));
  const pinnedItems = items
    .filter((item) => pinRank.has(idOf(item)))
    .sort((a, b) => pinRank.get(idOf(a))! - pinRank.get(idOf(b))!);
  const remainder = items.filter((item) => !pinRank.has(idOf(item)));
  return [...pinnedItems, ...remainder];
}
