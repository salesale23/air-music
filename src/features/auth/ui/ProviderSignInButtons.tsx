import { useEffect, useRef, useState } from "react";
import { DiscordFill, GoogleFill } from "@mingcute/react";
import type { ConnectionProvider } from "@/shared/api";
import { dismissToast, showToast } from "@/shared/ui";
import Button from "@/shared/ui/Button";
import { useTranslation } from "@/languages";
import { useProviderSignIn } from "../hooks/useProviderSignIn";

const WAITING_TOAST_ID = "auth-provider-waiting-toast";
const ERROR_TOAST_ID = "auth-error-toast";
const NETWORK_TOAST_IDS = [
  "network-timeout-toast",
  "network-error-toast",
  "server-error-500",
  "server-error-502",
  "server-error-503",
];

function dismissNetworkToasts() {
  for (const id of NETWORK_TOAST_IDS) dismissToast(id);
}

const PROVIDER_LABEL_KEYS: Record<ConnectionProvider, string> = {
  google: "common.google",
  discord: "common.discord",
};

const PROVIDERS: {
  id: ConnectionProvider;
  Icon: typeof GoogleFill;
}[] = [
  { id: "google", Icon: GoogleFill },
  { id: "discord", Icon: DiscordFill },
];

export function ProviderSignInButtons({
  disabled,
  onSignedIn,
}: {
  disabled: boolean;
  onSignedIn: () => void;
}) {
  const { t } = useTranslation();
  const { waitingFor, starting, error, start, cancel } =
    useProviderSignIn(onSignedIn);
  const lastProviderRef = useRef<ConnectionProvider | null>(null);
  const tRef = useRef(t);
  tRef.current = t;
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  const [failedProvider, setFailedProvider] =
    useState<ConnectionProvider | null>(null);

  useEffect(() => {
    if (!waitingFor) {
      dismissToast(WAITING_TOAST_ID);
      return;
    }
    const providerLabel = tRef.current(PROVIDER_LABEL_KEYS[waitingFor] ?? waitingFor);
    showToast(providerLabel, "loader", {
      id: WAITING_TOAST_ID,
      description: tRef.current("login.providers.waiting"),
      // Toast action buttons also trigger dismiss(), so cancelling in onDismiss covers both button click and swipe-dismiss once.
      action: {
        label: tRef.current("common.cancel"),
        onClick: () => {},
      },
      onDismiss: () => cancelRef.current(),
    });
    return () => {
      dismissToast(WAITING_TOAST_ID);
    };
  }, [waitingFor]);

  useEffect(() => {
    if (!error) return;
    dismissNetworkToasts();
    showToast(tRef.current(`login.providers.errors.${error}`), "error", {
      id: ERROR_TOAST_ID,
    });
    const provider = lastProviderRef.current;
    if (!provider) return;
    setFailedProvider(provider);
    const timer = window.setTimeout(() => {
      setFailedProvider((current) => (current === provider ? null : current));
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [error]);

  const busy = disabled || starting !== null || waitingFor !== null;
  const locked = disabled || waitingFor !== null;

  return (
    <div className="flex flex-col">
      <div className="grid grid-cols-2 gap-[8px]">
        {PROVIDERS.map(({ id, Icon }) => (
          <Button
            key={id}
            type="button"
            variant="secondary"
            disabled={locked}
            onClick={() => {
              if (busy) return;
              lastProviderRef.current = id;
              setFailedProvider(null);
              dismissToast(ERROR_TOAST_ID);
              void start(id);
            }}
            className={`h-[38px] w-full gap-[8px] px-[12px] text-[13px] transition-colors duration-300 ${
              failedProvider === id
                ? "!bg-red-500/[0.15] hover:!bg-red-500/[0.2]"
                : ""
            }`}
          >
            {waitingFor === id ? (
              <span className="h-[14px] w-[14px] animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : (
              <Icon size={16} />
            )}
            <span>{t(PROVIDER_LABEL_KEYS[id])}</span>
          </Button>
        ))}
      </div>
      <div className="my-[14px] flex items-center gap-[10px]">
        <span className="h-px flex-1 bg-border-primary" />
        <span className="text-caption text-text-tertiary">
          {t("login.providers.or")}
        </span>
        <span className="h-px flex-1 bg-border-primary" />
      </div>
    </div>
  );
}
