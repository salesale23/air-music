import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AccountConnection, AccountSession } from "@/shared/api";
import { debouncedStorage } from "@/shared/utils/storage";

interface AccountCacheSnapshot {
  userId: string | null;
  connections: AccountConnection[] | null;
  sessions: AccountSession[] | null;
  nameFont: string | null;
}

interface AccountCacheState extends AccountCacheSnapshot {
  setConnections: (userId: string, connections: AccountConnection[]) => void;
  setSessions: (userId: string, sessions: AccountSession[]) => void;
  setNameFont: (userId: string, nameFont: string | null) => void;
}

const CACHE_STORAGE_KEY = "air_account_cache_v1";

const EMPTY_CACHE: AccountCacheSnapshot = {
  userId: null,
  connections: null,
  sessions: null,
  nameFont: null,
};

/** entries belong to a single account: switching user drops whatever the previous one cached */
function patchForUser(
  cachedUserId: string | null,
  userId: string,
  patch: Partial<AccountCacheSnapshot>,
): Partial<AccountCacheSnapshot> {
  if (cachedUserId === userId) return patch;
  return { ...EMPTY_CACHE, userId, ...patch };
}

export const useAccountCacheStore = create<AccountCacheState>()(
  persist(
    (set, get) => ({
      ...EMPTY_CACHE,
      setConnections: (userId, connections) =>
        set(patchForUser(get().userId, userId, { connections })),
      setSessions: (userId, sessions) =>
        set(patchForUser(get().userId, userId, { sessions })),
      setNameFont: (userId, nameFont) =>
        set(patchForUser(get().userId, userId, { nameFont })),
    }),
    {
      name: CACHE_STORAGE_KEY,
      storage: createJSONStorage(() => debouncedStorage),
      partialize: (state): AccountCacheSnapshot => ({
        userId: state.userId,
        connections: state.connections,
        sessions: state.sessions,
        nameFont: state.nameFont,
      }),
    },
  ),
);

export function useCachedAccount<K extends keyof AccountCacheSnapshot>(
  userId: string | undefined,
  key: K,
): AccountCacheSnapshot[K] | null {
  return useAccountCacheStore((state) => {
    if (!userId || state.userId !== userId) return null;
    return state[key];
  });
}
