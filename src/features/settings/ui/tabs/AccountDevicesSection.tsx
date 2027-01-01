import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AndroidLine,
  AppleLine,
  CellphoneLine,
  ComputerLine,
  ExitLine,
  LinuxLine,
  WindowsLine,
} from "@mingcute/react";
import { useTranslation } from "@/languages";
import { api, resolveApiErrorMessage, type AccountSession } from "@/shared/api";
import { ConfirmPill, useToast } from "@/shared/ui";
import { SettingSection } from "../controls";
import { useAuthStore } from "@/features/auth";
import {
  useAccountCacheStore,
  useCachedAccount,
} from "../../store/accountCacheStore";
import {
  ExpandingAction,
  PlainPill,
  ROLL_EASE,
  Tile,
  TileRow,
} from "./AccountTiles";
import {
  deviceShortName,
  deviceTitle,
  formatAgo,
  formatDay,
} from "./accountFormat";

type Translate = (
  key: string,
  params?: Record<string, string | number>,
) => string;

type DevicesState =
  | { kind: "loading" }
  | { kind: "failed" }
  | { kind: "ready"; items: AccountSession[] };

const DEVICE_ICON_SIZE = 18;
// the sign-out-others button carries the smaller icon of the header actions
const HEADER_ICON_SIZE = 16;

const SESSION_ENTER = { height: 0, opacity: 0, y: 12 };
const SESSION_SHOWN = { height: "auto", opacity: 1, y: 0 };
const SESSION_LEAVE = { height: 0, opacity: 0, y: -12 };
const SESSION_MOTION = { duration: 0.28, ease: ROLL_EASE };

function useDevicesState() {
  const userId = useAuthStore((state) => state.user?.id);
  const cached = useCachedAccount(userId, "sessions");
  const setSessions = useAccountCacheStore((state) => state.setSessions);
  const [fetchState, setFetchState] = useState<"loading" | "failed" | "fresh">(
    "loading",
  );

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const answer = await api.fetchAccountSessions();
      setSessions(userId, answer.items);
      setFetchState("fresh");
    } catch {
      setFetchState("failed");
    }
  }, [userId, setSessions]);

  let state: DevicesState;
  if (fetchState === "failed" && !cached) {
    state = { kind: "failed" };
  } else if (cached) {
    state = { kind: "ready", items: cached };
  } else {
    state = { kind: "loading" };
  }

  return {
    state,
    load,
    setLoading: () => setFetchState("loading"),
    setFailed: () => setFetchState("failed"),
  };
}

function DeviceIcon({ device }: { device: AccountSession["device"] }) {
  switch (device.os) {
    case "windows":
      return <WindowsLine size={DEVICE_ICON_SIZE} />;
    case "macos":
      return <AppleLine size={DEVICE_ICON_SIZE} />;
    case "ios":
      return <CellphoneLine size={DEVICE_ICON_SIZE} />;
    case "android":
      return <AndroidLine size={DEVICE_ICON_SIZE} />;
    case "linux":
      return <LinuxLine size={DEVICE_ICON_SIZE} />;
    default:
      return <ComputerLine size={DEVICE_ICON_SIZE} />;
  }
}

function ComputerTile() {
  return (
    <Tile>
      <ComputerLine size={DEVICE_ICON_SIZE} />
    </Tile>
  );
}

interface SessionRowProps {
  item: AccountSession;
  locale: string;
  t: Translate;
  busy: boolean;
  onEnd: (id: string) => void;
}

/** one signed-in device: its name, when it signed in, and how to end that session */
function SessionRow({ item, locale, t, busy, onEnd }: SessionRowProps) {
  const unknown = t("settings.account.devices.unknown");
  const since = formatDay(item.signedInAt, locale);
  return (
    <motion.div
      initial={SESSION_ENTER}
      animate={SESSION_SHOWN}
      exit={SESSION_LEAVE}
      transition={SESSION_MOTION}
      className="overflow-hidden"
    >
      <TileRow
        tile={
          <Tile>
            <DeviceIcon device={item.device} />
          </Tile>
        }
        title={
          <span className="truncate">{deviceTitle(item.device, unknown)}</span>
        }
        description={
          item.current
            ? t("settings.account.devices.this_device_since", { date: since })
            : t("settings.account.devices.signed_in", { date: since })
        }
        control={
          item.current ? (
            <span className="text-body text-text-tertiary">
              {t("settings.account.devices.now")}
            </span>
          ) : (
            <ConfirmPill
              label={formatAgo(item.lastActiveAt, locale)}
              actionLabel={t("settings.account.devices.end")}
              confirmLabel={t("settings.account.devices.end_named", {
                device: deviceShortName(item.device, unknown),
              })}
              onConfirm={() => onEnd(item.id)}
              disabled={busy}
            />
          )
        }
      />
    </motion.div>
  );
}

export function AccountDevicesSection({ reloadKey }: { reloadKey: number }) {
  const { t, locale } = useTranslation();
  const { toast } = useToast();
  const { state, load, setLoading, setFailed } = useDevicesState();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err) {
      console.error("[AccountDevicesSection] session action failed:", err);
      toast.error(
        resolveApiErrorMessage(err, t, "settings.account.devices.failed"),
      );
      setFailed();
    } finally {
      setBusy(false);
    }
  };

  const others =
    state.kind === "ready" ? state.items.filter((item) => !item.current) : [];

  return (
    <SettingSection
      label={t("settings.account.devices.title")}
      action={
        others.length > 0 ? (
          <ExpandingAction
            icon={<ExitLine size={HEADER_ICON_SIZE} />}
            label={t("settings.account.devices.end_others")}
            confirmLabel={t("settings.account.devices.end_others_count", {
              count: others.length,
            })}
            onConfirm={() => void run(() => api.endOtherAccountSessions())}
            disabled={busy}
          />
        ) : undefined
      }
    >
      {state.kind === "loading" ? (
        <TileRow
          tile={<ComputerTile />}
          title={t("settings.account.devices.loading")}
        />
      ) : state.kind === "failed" ? (
        <TileRow
          tile={<ComputerTile />}
          title={t("settings.account.devices.failed")}
          control={
            <PlainPill
              label={t("settings.account.devices.retry")}
              onClick={() => {
                setLoading();
                void load();
              }}
            />
          }
        />
      ) : (
        <AnimatePresence initial={false}>
          {state.items.map((item) => (
            <SessionRow
              key={item.id}
              item={item}
              locale={locale}
              t={t}
              busy={busy}
              onEnd={(id) => void run(() => api.endAccountSession(id))}
            />
          ))}
        </AnimatePresence>
      )}
    </SettingSection>
  );
}
