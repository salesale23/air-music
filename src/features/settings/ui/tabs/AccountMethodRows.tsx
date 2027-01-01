import { useEffect, useRef, type ReactNode } from "react";
import { DiscordFill, GoogleFill } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { useDiscordConnection, useMyBadges } from "@/features/discord";
import { AirBadges } from "@/entities/badge";
import { ToggleSwitch } from "@/shared/ui";
import type { AccountConnection } from "@/shared/api";
import { Tile, TileRow } from "./AccountTiles";

type Translate = (
  key: string,
  params?: Record<string, string | number>,
) => string;
type LinkedAccount = NonNullable<AccountConnection["account"]>;
interface BadgeName {
  name: string;
}

const ICON_SIZE = 18;
const BADGE_SIZE = 16;
const CANCEL_BUTTON_CLASS =
  "cursor-pointer border-0 bg-transparent p-0 text-caption font-[500] text-text-secondary underline-offset-2 hover:text-text-primary hover:underline";

/** inline "waiting… cancel" note shown while a connection is being authorised */
function Waiting({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      {t("settings.account.methods.waiting_short")}{" "}
      <button type="button" onClick={onCancel} className={CANCEL_BUTTON_CLASS}>
        {t("common.cancel")}
      </button>
    </>
  );
}

/** the connected handle, marking it when it is the only sign-in method left */
function linkedLabel(username: string, locked: boolean, t: Translate): string {
  return locked
    ? t("settings.account.methods.only_method", { name: username })
    : username;
}

/** Discord handle with its badge names trailing after a separator dot */
function discordLabel(
  handle: string,
  badges: ReadonlyArray<BadgeName>,
  locked: boolean,
  t: Translate,
): string {
  if (locked) return linkedLabel(handle, true, t);
  if (badges.length === 0) return handle;
  return `${handle} · ${badges.map((badge) => badge.name).join(", ")}`;
}

/** decides what unchecking or checking a provider switch means for the current connection state */
function flipProvider(
  next: boolean,
  linked: boolean,
  waiting: boolean,
  connect: () => unknown,
  cancel: () => void,
  disconnect: () => void,
): void {
  if (next) {
    void connect();
  } else if (waiting && !linked) {
    cancel();
  } else {
    disconnect();
  }
}

export function GoogleMethodRow({
  connection,
  waiting,
  busy,
  onConnect,
  onDisconnect,
  onCancel,
}: {
  connection: AccountConnection | undefined;
  waiting: boolean;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const account: LinkedAccount | null = connection?.account ?? null;
  const available = Boolean(connection?.available);
  const locked = Boolean(connection?.onlySignInMethod);

  let description: ReactNode;
  if (account) {
    description = linkedLabel(account.username, locked, t);
  } else if (waiting) {
    description = <Waiting onCancel={onCancel} />;
  } else if (connection && !available) {
    description = t("settings.account.methods.unavailable");
  } else {
    description = t("settings.account.methods.not_connected");
  }

  return (
    <TileRow
      tile={
        <Tile>
          <GoogleFill size={ICON_SIZE} />
        </Tile>
      }
      title={t("common.google")}
      description={description}
      control={
        <ToggleSwitch
          variant="rd"
          checked={Boolean(account) || waiting}
          disabled={busy || locked || (!account && !available)}
          ariaLabel={t("common.google")}
          onChange={(next) =>
            flipProvider(
              next,
              Boolean(account),
              waiting,
              onConnect,
              onCancel,
              onDisconnect,
            )
          }
        />
      }
    />
  );
}

export function DiscordMethodRow({
  locked,
  onChange,
  onDisconnect,
}: {
  locked: boolean;
  onChange: () => void;
  onDisconnect: () => void;
}) {
  const { t } = useTranslation();
  const discord = useDiscordConnection();
  const linked = discord.connection;
  const badges = useMyBadges(linked?.username ?? null);
  const changed = useRef(onChange);
  changed.current = onChange;
  const linkedName = linked?.username ?? null;

  useEffect(() => {
    changed.current();
  }, [linkedName]);

  const handle = linked ? `@${linked.username}` : null;
  let description: ReactNode;
  if (handle) {
    description = discordLabel(handle, badges, locked, t);
  } else if (discord.waiting) {
    description = <Waiting onCancel={discord.cancel} />;
  } else {
    description = t("settings.account.methods.not_connected");
  }

  return (
    <TileRow
      tile={
        <Tile>
          <DiscordFill size={ICON_SIZE} />
        </Tile>
      }
      title={
        <>
          <span className="truncate">{t("common.discord")}</span>
          <AirBadges badges={badges} size={BADGE_SIZE} />
        </>
      }
      description={description}
      control={
        discord.signedIn ? (
          <ToggleSwitch
            variant="rd"
            checked={Boolean(linked) || discord.waiting}
            disabled={discord.busy || discord.loading || locked}
            ariaLabel={t("common.discord")}
            onChange={(next) =>
              flipProvider(
                next,
                Boolean(linked),
                discord.waiting,
                discord.connect,
                discord.cancel,
                onDisconnect,
              )
            }
          />
        ) : null
      }
    />
  );
}

export function useDiscordActions() {
  const { t } = useTranslation();
  const { disconnect, error } = useDiscordConnection();
  return {
    disconnect: () => disconnect(),
    error: error ? t(`settings.connectors.discord.${error}`) : null,
  };
}
