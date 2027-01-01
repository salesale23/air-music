import { create } from "zustand";
import { api } from "@/shared/api";
import type { Share } from "@/shared/contracts";

/**
 * Shares sent to this user, waiting to be opened. Closing a card dismisses
 * it on the server; a per-session dismissal ledger (share id + creation
 * time, since the same share can be re-sent with a fresh timestamp) stops a
 * racing reload from bringing a just-closed card back.
 */
interface SharesState {
  items: Share[];
  load: () => Promise<void>;
  receive: (share: Share) => void;
  close: (id: string) => Promise<void>;
  reset: () => void;
}

const dismissedKeys = new Set<string>();
const keyOf = (share: Share): string => share.id + "@" + share.createdAt;

export const useSharesStore = create<SharesState>()((set, get) => ({
  items: [],

  load: async () => {
    let result: Awaited<ReturnType<typeof api.listShares>>;
    try {
      result = await api.listShares();
    } catch {
      return;
    }
    set({
      items: result.items.filter((share) => !dismissedKeys.has(keyOf(share))),
    });
  },

  receive: (share) => {
    set((state) => ({
      items: [share, ...state.items.filter((entry) => entry.id !== share.id)],
    }));
  },

  close: async (id) => {
    const target = get().items.find((entry) => entry.id === id);
    if (!target) return;
    dismissedKeys.add(keyOf(target));
    set((state) => ({ items: state.items.filter((entry) => entry.id !== id) }));
    try {
      await api.dismissShare(id);
    } catch {
      // dismissal did not reach the server; the share returns next start
    }
  },

  reset: () => {
    dismissedKeys.clear();
    set({ items: [] });
  },
}));