import { useEffect as useEff, useState as useS } from "react";
import type { DiscordConnectionStatus as LinkStatus } from "../contracts";

const POLL_EVERY = 4000;

/** the desktop app's rich presence connection, polled while the card is on screen */
export function useDiscordStatus() {
  const [rpcStatus, setRpcStatus] = useS<LinkStatus>({
    connected: false,
  });
  const [pending, setPending] = useS(true);

  useEff(() => {
    let stopped = false;

    const check = () => {
      const readBridge = window.airElectron?.getDiscordStatus;
      if (!readBridge) {
        setPending(false);
        return;
      }
      readBridge()
        .then((next) => {
          if (!stopped && next) setRpcStatus(next);
        })
        .finally(() => {
          if (!stopped) setPending(false);
        });
    };

    check();
    const timer = setInterval(check, POLL_EVERY);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);

  return { status: rpcStatus, loading: pending };
}
