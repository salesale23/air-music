import { useEffect, useState } from "react";
import { LuCheck, LuCopy, LuListPlus, LuRadio } from "react-icons/lu";
import { useTranslation } from "@/languages";
import {
  DialogActions,
  DialogButton,
  showToast,
  UserAvatar,
} from "@/shared/ui";
import { useAuthStore } from "@/features/auth";
import { connectSharedAir, useSharedAirStore } from "../store/sharedAirStore";
import SharedAirDialog, { type SharedAirDialogMode } from "./SharedAirDialog";

// rd look: tonal pills on the queue drawer's surface tokens
const ACTION_CLASS =
  "!h-8 !rounded-full !bg-rd-surface-high !px-gutter-md !text-[12px] !leading-[16px] !font-[500] !tracking-[0.2px] !text-rd-on-surface hover:!bg-rd-surface-highest";
const ACTION_DANGER_CLASS =
  "!h-8 !rounded-full !bg-rd-error/10 !px-gutter-md !text-[12px] !leading-[16px] !font-[500] !tracking-[0.2px] !text-rd-error hover:!bg-rd-error/20 hover:!opacity-100";
const COPIED_RESET_MS = 1600;
const CARD_CLASS =
  "flex flex-col gap-gutter-sm rounded-rd-md border border-rd-outline-variant bg-rd-surface-container p-gutter-sm select-none";
const HEAD_ROW_CLASS = "flex min-w-0 items-center gap-gutter-sm";
const TITLE_CLASS =
  "truncate font-rd-display text-[13px] font-[600] leading-[18px] text-rd-on-surface";
const HINT_CLASS =
  "truncate font-rd-display text-[12px] leading-[16px] text-rd-on-surface-variant";

/**
 * The Shared Air card at the top of the queue drawer. It shows the way in
 * (host or join), the invite code while hosting, or who is hosting while joined.
 */
export default function SharedAirCard() {
  const { t } = useTranslation();
  const role = useSharedAirStore((state) => state.role);
  const host = useSharedAirStore((state) => state.host);
  const guest = useSharedAirStore((state) => state.guest);
  const hostEnd = useSharedAirStore((state) => state.hostEnd);
  const guestLeave = useSharedAirStore((state) => state.guestLeave);
  const user = useAuthStore((state) => state.user);
  const [dialog, setDialog] = useState<SharedAirDialogMode | null>(null);
  const [copied, setCopied] = useState(false);

  // the store listens to the main process as soon as a screen that uses it is up
  useEffect(() => {
    connectSharedAir();
  }, []);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_RESET_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copyCode = () => {
    if (!host) return;
    void navigator.clipboard
      .writeText(host.formattedCode)
      .then(() => {
        setCopied(true);
        showToast(t("shared_air.code_copied"), "checkmark");
      })
      .catch(() => undefined);
  };

  if (role === "host" && host) {
    const listeners = host.members.length;
    return (
      <div className={CARD_CLASS}>
        <div className={HEAD_ROW_CLASS}>
          <UserAvatar user={user} size={40} />
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <span className={TITLE_CLASS}>{t("shared_air.hosting_title")}</span>
            <span className={HINT_CLASS}>
              {!host.connected
                ? t("shared_air.connecting")
                : listeners > 0
                  ? t("shared_air.listeners", { n: listeners })
                  : t("shared_air.no_listeners")}
            </span>
          </div>
        </div>
        <div className="flex items-center justify-center overflow-hidden rounded-rd-md border border-rd-outline-variant bg-rd-surface-low px-gutter-sm py-[7px]">
          <span className="whitespace-nowrap font-rd-mono text-[14px] font-[600] leading-[20px] tracking-[0.08em] text-rd-on-surface select-text">
            {host.formattedCode}
          </span>
        </div>
        <DialogActions>
          <DialogButton className={ACTION_CLASS} onClick={copyCode}>
            {copied ? <LuCheck size={14} /> : <LuCopy size={14} />}
            {t("shared_air.copy_code")}
          </DialogButton>
          <DialogButton
            variant="danger"
            className={ACTION_DANGER_CLASS}
            onClick={() => void hostEnd()}
          >
            {t("shared_air.end")}
          </DialogButton>
        </DialogActions>
      </div>
    );
  }

  if (role === "guest" && guest) {
    const hostInfo = guest.snapshot?.host;
    return (
      <div className={CARD_CLASS}>
        <div className={HEAD_ROW_CLASS}>
          <UserAvatar
            user={
              hostInfo
                ? { displayName: hostInfo.name, avatarUrl: hostInfo.avatarUrl }
                : null
            }
            size={40}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
            <span className={TITLE_CLASS}>
              {hostInfo
                ? t("shared_air.hosted_by", { name: hostInfo.name })
                : t("shared_air.title")}
            </span>
            <span className={HINT_CLASS}>
              {hostInfo
                ? t("shared_air.guest_joined")
                : t("shared_air.guest_waiting")}
            </span>
          </div>
        </div>
        <DialogActions>
          <DialogButton
            className={ACTION_CLASS}
            onClick={() => void guestLeave()}
          >
            {t("shared_air.leave")}
          </DialogButton>
        </DialogActions>
      </div>
    );
  }

  return (
    <div className={CARD_CLASS}>
      <div className={HEAD_ROW_CLASS}>
        <span className="flex size-[40px] shrink-0 items-center justify-center rounded-full bg-rd-surface-high text-rd-accent">
          <LuRadio size={19} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
          <span className={TITLE_CLASS}>{t("shared_air.title")}</span>
          <span className={HINT_CLASS}>{t("shared_air.tagline")}</span>
        </div>
      </div>
      <DialogActions>
        <DialogButton
          className={ACTION_CLASS}
          onClick={() => setDialog("host")}
        >
          <LuRadio size={14} />
          {t("shared_air.host_button")}
        </DialogButton>
        <DialogButton
          className={ACTION_CLASS}
          onClick={() => setDialog("join")}
        >
          <LuListPlus size={14} />
          {t("shared_air.join_button")}
        </DialogButton>
      </DialogActions>
      <SharedAirDialog mode={dialog} onClose={() => setDialog(null)} />
    </div>
  );
}
