import { create as makeStore } from "zustand";
import {
  persist as persistStore,
  createJSONStorage as jsonStorage,
} from "zustand/middleware";
import { debouncedStorage as debounced } from "@/shared/utils/storage";
import type {
  DiscordConnection as LinkInfo,
  ProfileBadge as Badge,
} from "@/shared/contracts";

interface DiscordLinkSnapshot {
  userId: string | null;
  connection: LinkInfo | null;
  badges: Badge[];
  checked: boolean;
}

interface DiscordLinkState extends DiscordLinkSnapshot {
  setConnection: (userId: string, connection: LinkInfo | null) => void;
  setBadges: (userId: string, badges: Badge[]) => void;
  reset: () => void;
}

const BLANK_LINK: DiscordLinkSnapshot = {
  userId: null,
  connection: null,
  badges: [],
  checked: false,
};

function snapshotOf(state: DiscordLinkState): DiscordLinkSnapshot {
  return {
    userId: state.userId,
    connection: state.connection,
    badges: state.badges,
    checked: state.checked,
  };
}

export const useDiscordLinkStore = makeStore<DiscordLinkState>()(
  persistStore(
    (set, get) => ({
      ...BLANK_LINK,
      setConnection: (userId, connection) => {
        const current = get();
        const sameAccount = current.userId === userId;
        // badges belong to the connection they came with: keep them only for the same account
        set({
          userId,
          connection,
          checked: true,
          badges: sameAccount && connection ? current.badges : [],
        });
      },
      setBadges: (userId, badges) => {
        if (get().userId !== userId) set({ ...BLANK_LINK, userId });
        set({ badges });
      },
      reset: () => set(BLANK_LINK),
    }),
    {
      name: "air_discord_link_v1",
      storage: jsonStorage(() => debounced),
      partialize: snapshotOf,
    },
  ),
);
