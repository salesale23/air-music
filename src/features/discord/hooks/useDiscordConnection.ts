import {
  useCallback as useCb,
  useEffect as useEff,
  useRef as useBox,
  useState as useS,
} from "react";
import { api as client, ApiError as ApiFailure } from "@/shared/api";
import { openExternalUrl } from "@/shared/lib/openExternal";
import type { DiscordConnection as LinkInfo } from "@/shared/contracts";
import { useDiscordLinkStore as useLinkStore } from "../store/discordLinkStore";
import { useSignedInUserId as useSignedInId } from "./useSignedInUserId";

const POLL_EVERY = 2_000;
const WAIT_CAP = 10 * 60_000;

export type DiscordConnectionError = "not_configured" | "timeout" | "failed";

export interface DiscordConnectionState {
  signedIn: boolean;
  loading: boolean;
  connection: LinkInfo | null;
  waiting: boolean;
  busy: boolean;
  error: DiscordConnectionError | null;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  cancel: () => void;
}

/** reads the signed-in account's discord link, links a new one through the provider and polls until it lands */
export function useDiscordConnection(): DiscordConnectionState {
  const accountId = useSignedInId();
  const isMine = useLinkStore((state) => state.userId === accountId);
  const link = useLinkStore((state) =>
    state.userId === accountId ? state.connection : null,
  );
  const checked = useLinkStore((state) =>
    state.userId === accountId ? state.checked : false,
  );
  const storeConnection = useLinkStore((state) => state.setConnection);
  const [waiting, setWaiting] = useS(false);
  const [busy, setBusy] = useS(false);
  const [error, setError] = useS<DiscordConnectionError | null>(null);
  const waitStarted = useBox(0);

  const reload = useCb(async () => {
    if (!accountId) return null;
    const profile = await client.getMyProfile();
    const discord = profile.identity.discord;
    storeConnection(accountId, discord);
    return discord;
  }, [accountId, storeConnection]);

  useEff(() => {
    if (!accountId) return;
    void reload().catch(() => undefined);
  }, [accountId, reload]);

  // while the browser round trip is out, re-check on a timer and whenever the window regains focus
  useEff(() => {
    if (!waiting) return;
    const pollCheck = () => {
      if (Date.now() - waitStarted.current > WAIT_CAP) {
        setWaiting(false);
        setError("timeout");
        return;
      }
      reload().then(
        (found) => {
          if (found) setWaiting(false);
        },
        () => undefined,
      );
    };
    const timer = window.setInterval(pollCheck, POLL_EVERY);
    window.addEventListener("focus", pollCheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", pollCheck);
    };
  }, [waiting, reload]);

  const connectAccount = useCb(async () => {
    setBusy(true);
    setError(null);
    try {
      const { authorizeUrl } = await client.connectAccount("discord");
      waitStarted.current = Date.now();
      openExternalUrl(authorizeUrl);
      setWaiting(true);
    } catch (err) {
      const unconfigured =
        err instanceof ApiFailure && err.code === "PROVIDER_NOT_CONFIGURED";
      setError(unconfigured ? "not_configured" : "failed");
    } finally {
      setBusy(false);
    }
  }, []);

  const disconnectAccount = useCb(async () => {
    if (!accountId) return;
    setBusy(true);
    setError(null);
    try {
      await client.disconnectAccount("discord");
      storeConnection(accountId, null);
      setWaiting(false);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }, [accountId, storeConnection]);

  const cancelWait = useCb(() => {
    setWaiting(false);
    setError(null);
  }, []);

  return {
    signedIn: accountId !== null,
    loading: accountId !== null && !(isMine && checked),
    connection: link,
    waiting,
    busy,
    error,
    connect: connectAccount,
    disconnect: disconnectAccount,
    cancel: cancelWait,
  };
}
