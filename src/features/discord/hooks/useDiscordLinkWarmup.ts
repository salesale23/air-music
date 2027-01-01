import { useEffect as useEff } from "react";
import { api as client } from "@/shared/api";
import { useSignedInUserId as useSignedInId } from "./useSignedInUserId";
import { useDiscordLinkStore as useLinkStore } from "../store/discordLinkStore";

const WARMUP_DELAY = 4_000;

/** fills the discord link store a few seconds after sign-in, when the app is otherwise idle */
export function useDiscordLinkWarmup(): void {
  const accountId = useSignedInId();

  useEff(() => {
    if (!accountId) return;
    const handle = window.setTimeout(() => {
      void client
        .getMyProfile()
        .then(async (profile) => {
          const { setConnection, setBadges } = useLinkStore.getState();
          setConnection(accountId, profile.identity.discord);
          if (!profile.identity.discord) return;
          const view = await client.getProfile(accountId);
          setBadges(accountId, view.user.badges ?? []);
        })
        .catch(() => undefined);
    }, WARMUP_DELAY);
    return () => window.clearTimeout(handle);
  }, [accountId]);
}
