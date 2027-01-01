import { useState as useRetryState } from "react";
import {
  DiscordFill as DiscordGlyph,
  InformationLine as InfoGlyph,
  TelegramFill as TelegramGlyph,
} from "@mingcute/react";
import { useTranslation as useI18n } from "@/languages";
import {
  DIALOG_BODY_CLASS as DIALOG_BODY,
  DIALOG_DESCRIPTION_CLASS as DIALOG_DESCRIPTION,
  DIALOG_TITLE_CLASS as DIALOG_TITLE,
  DialogActions as DialogFooter,
  DialogButton as ModalButton,
} from "@/shared/ui";
import IssueDialog from "@/shared/ui/Dialog";
import { cn as classNames } from "@/shared/lib";
import { useConnectionStatusStore as useConnectionStatus } from "../store/connectionStatusStore";
import { retryConnection as recheckConnection } from "../engine/connectionController";
import {
  isBlockIssue as isBlockedCase,
  isOurSideIssue as isProviderSideCase,
  type ConnectionIssue as IssueKind,
} from "../lib/classify";

const SCREEN_FONT = { fontFamily: "var(--font-inter)" } as const;
const DISCORD_INVITE = "https://discord.gg/Wj4vgmwNWB";
const TELEGRAM_LINK = "http://localhost:3000/telegram";
const EXTERNAL_TARGET = "_blank";
const EXTERNAL_FEATURES = "noopener,noreferrer";
const DIALOG_ROLE = "alertdialog";
const NEWS_BUTTON_TYPE = "button";
const PRIMARY_VARIANT = "primary";
const SECONDARY_VARIANT = "secondary";
const FALLBACK_LOCALE = "en";
const OFFLINE_KIND: IssueKind = "offline";

const goExternal = (link: string): void => {
  window.open(link, EXTERNAL_TARGET, EXTERNAL_FEATURES);
};

/** row shared with the sign-out and other alert dialogs: buttons sit on a single line */
const BUTTON_BASE_CLASS = "!min-w-0 !flex-auto !px-[10px]";
const DARK_PRIMARY_CLASS =
  "dark:!bg-white dark:!text-black dark:hover:!bg-white/90";
const PRIMARY_BUTTON_CLASS = classNames(BUTTON_BASE_CLASS, DARK_PRIMARY_CLASS);
const DISMISS_BLOCKED_CLASS = "!bg-fill-subtle !text-text-secondary";

const HEADER_CLASS = "flex min-w-0 flex-col gap-[6px]";
const NOTE_LIST_CLASS = "mt-[14px] flex flex-col gap-[6px]";
const NOTE_ROW_CLASS =
  "m-0 flex items-start gap-[8px] rounded-[12px] bg-black/[0.04] px-[12px] py-[10px] text-[12.5px] leading-[1.45] text-text-secondary dark:bg-white/[0.05]";
const NOTE_ICON_CLASS = "mt-[2px] shrink-0 text-text-tertiary";
const NOTE_BODY_CLASS = "min-w-0";
const NEWS_ROW_CLASS = "mt-[12px] flex flex-wrap gap-[6px]";
const FOOTER_CLASS = "mt-[20px] !flex-nowrap";
const ICON_ONLY_CLASS = "shrink-0";
const NEWS_LINK_CLASS =
  "inline-flex h-[30px] cursor-pointer items-center gap-[6px] rounded-full border-0 bg-fill px-[12px] text-[12.5px] font-[500] leading-none text-text-secondary transition-colors hover:bg-fill-hover hover:text-text-primary";

/** heading and explanation for every issue, written as locale keys */
type IssueCopyKeys = [string, string];

const ISSUE_COPY: Record<IssueKind, IssueCopyKeys> = {
  isp_blocked_all: [
    "connectivity.issue_isp_blocked_all_title",
    "connectivity.issue_isp_blocked_all_desc",
  ],
  youtube_blocked: [
    "connectivity.issue_youtube_blocked_title",
    "connectivity.issue_youtube_blocked_desc",
  ],
  youtube_refused: [
    "offline.issue_youtube_refused_title",
    "offline.issue_youtube_refused_desc",
  ],
  api_degraded: [
    "connectivity.issue_api_degraded_title",
    "connectivity.issue_api_degraded_desc",
  ],
  api_outage: [
    "connectivity.issue_api_outage_title",
    "connectivity.issue_api_outage_desc",
  ],
  offline: ["offline.issue_offline_title", "connectivity.issue_offline_desc"],
};

/** status-feed note in the reader's language, else English, else nothing */
const remoteNoteFor = (
  issue: IssueKind,
  message: Record<string, string> | null,
  locale: string,
): string | null => {
  if (message === null || !isProviderSideCase(issue)) return null;
  const language = locale.split("-")[0]?.toLowerCase() ?? FALLBACK_LOCALE;
  const translated = message[language];
  const english = message[FALLBACK_LOCALE];
  return translated ?? english ?? null;
};

const ConnectionIssueModal = () => {
  const { t, locale } = useI18n();
  const activeIssue = useConnectionStatus((s) => s.activeIssue);
  const isOpen = useConnectionStatus((s) => s.modalOpen);
  const youtubeReachable = useConnectionStatus((s) => s.youtubeReachable);
  const remoteMessage = useConnectionStatus((s) => s.remoteMessage);
  const closeModal = useConnectionStatus((s) => s.closeModal);
  const [retrying, setRetrying] = useRetryState(false);
  const [lastShown, setLastShown] = useRetryState<IssueKind>(OFFLINE_KIND);

  // hold the previous issue on screen while the dialog animates out
  if (activeIssue && activeIssue !== lastShown) {
    setLastShown(activeIssue);
  }
  const issue = activeIssue ?? lastShown;
  const [titleKey, descKey] = ISSUE_COPY[issue];

  const remoteNote = remoteNoteFor(issue, remoteMessage, locale);
  const outageHint =
    issue === "api_outage" && youtubeReachable
      ? t("connectivity.outage_local_playback_hint")
      : null;
  const notes = [remoteNote, outageHint].filter((note): note is string =>
    Boolean(note),
  );

  const blocked = isBlockedCase(issue);
  const ourSide = isProviderSideCase(issue);
  const newsLabels = {
    telegram: t("connectivity.news_telegram"),
    discord: t("connectivity.news_discord"),
  };
  const openTicketText = t("connectivity.open_discord_ticket");
  const dismissText = t("connectivity.dismiss");

  const retry = async () => {
    setRetrying(true);
    try {
      await recheckConnection();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <IssueDialog
      open={isOpen && activeIssue !== null}
      onOpenChange={(nextOpen) => (nextOpen ? undefined : closeModal())}
      maxWidth={480}
      zIndex={260}
    >
      <div className={DIALOG_BODY} role={DIALOG_ROLE} style={SCREEN_FONT}>
        <div className={HEADER_CLASS}>
          <h2 className={DIALOG_TITLE}>{t(titleKey)}</h2>
          <p className={DIALOG_DESCRIPTION}>{t(descKey)}</p>
        </div>

        {notes.length > 0 ? (
          <div className={NOTE_LIST_CLASS}>
            {notes.map((note) => (
              <p key={note} className={NOTE_ROW_CLASS}>
                <InfoGlyph size={14} className={NOTE_ICON_CLASS} />
                <span className={NOTE_BODY_CLASS}>{note}</span>
              </p>
            ))}
          </div>
        ) : null}

        {/* for our-side incidents, point to where updates are posted as small links */}
        {ourSide ? (
          <div className={NEWS_ROW_CLASS}>
            <NewsLink
              Icon={TelegramGlyph}
              label={newsLabels.telegram}
              url={TELEGRAM_LINK}
            />
            <NewsLink
              Icon={DiscordGlyph}
              label={newsLabels.discord}
              url={DISCORD_INVITE}
            />
          </div>
        ) : null}

        <DialogFooter className={FOOTER_CLASS}>
          {blocked ? (
            <ModalButton
              variant={PRIMARY_VARIANT}
              className={PRIMARY_BUTTON_CLASS}
              onClick={() => goExternal(DISCORD_INVITE)}
            >
              <DiscordGlyph size={15} className={ICON_ONLY_CLASS} />
              {openTicketText}
            </ModalButton>
          ) : null}
          <ModalButton
            variant={blocked ? SECONDARY_VARIANT : PRIMARY_VARIANT}
            className={blocked ? BUTTON_BASE_CLASS : PRIMARY_BUTTON_CLASS}
            loading={retrying}
            onClick={() => void retry()}
          >
            {t("offline.try_again")}
          </ModalButton>
          <ModalButton
            className={classNames(
              BUTTON_BASE_CLASS,
              blocked && DISMISS_BLOCKED_CLASS,
            )}
            onClick={closeModal}
          >
            {dismissText}
          </ModalButton>
        </DialogFooter>
      </div>
    </IssueDialog>
  );
};

export default ConnectionIssueModal;

type NewsLinkProps = {
  Icon: typeof TelegramGlyph;
  label: string;
  url: string;
};

function NewsLink({ Icon, label, url }: NewsLinkProps) {
  return (
    <button
      type={NEWS_BUTTON_TYPE}
      onClick={() => goExternal(url)}
      className={NEWS_LINK_CLASS}
    >
      <Icon size={14} className={ICON_ONLY_CLASS} />
      <span>{label}</span>
    </button>
  );
}
