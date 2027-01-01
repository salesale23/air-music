import { useEffect as useEff } from "react";
import { api as client } from "@/shared/api";
import type { ProfileBadge as Badge } from "@/shared/contracts";
import { useSignedInUserId as useSignedInId } from "./useSignedInUserId";
import { useDiscordLinkStore as useLinkStore } from "../store/discordLinkStore";

const NO_BADGE_LIST: Badge[] = [];

/** the signed-in account's profile badges, refetched whenever the refresh key changes */
export function useMyBadges(refreshKey?: unknown): Badge[] {
  const accountId = useSignedInId();
  const list = useLinkStore((state) =>
    state.userId === accountId ? state.badges : NO_BADGE_LIST,
  );
  const saveBadges = useLinkStore((state) => state.setBadges);

  useEff(() => {
    if (!accountId) return;
    let alive = true;

    async function fetchBadges(ownerId: string): Promise<void> {
      try {
        const view = await client.getProfile(ownerId);
        if (alive) saveBadges(ownerId, view.user.badges ?? []);
      } catch {
        // keep whatever badges were already there
      }
    }

    void fetchBadges(accountId);
    return () => {
      alive = false;
    };
  }, [accountId, refreshKey, saveBadges]);

  return list;
}
