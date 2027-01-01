import { useMemo } from "react";
import { Refresh1Line } from "@mingcute/react";
import { useTranslation, getTranslationsForAllLocales } from "@/languages";
import logo from "@/assets/logo.png";
import { AboutTabLinks } from "./AboutTabLinks";
import { AboutBackdrop } from "./AboutBackdrop";
import { useAboutAppVersion } from "./useAboutAppVersion";

const ABOUT_SEARCH_KEYS = [
  "settings.about.air",
  "settings.about.tagline",
  "settings.about.updates_title",
  "settings.about.build_info",
];

const CARD_CLASS =
  "relative flex min-h-[340px] w-full flex-col overflow-hidden rounded-panel bg-fill-subtle p-[28px]";
const LOGO_CLASS = "theme-logo h-[34px] w-[34px] rounded-[8px]";
const VERSION_CHIP_CLASS =
  "inline-flex h-[34px] items-center gap-[8px] rounded-full bg-fill-hover px-[14px] text-label font-[600] text-text-primary select-none";
const STATUS_DOT_CLASS = "size-[8px] rounded-full bg-emerald-400";
const UPDATE_BUTTON_CLASS =
  "flex h-[42px] items-center gap-[10px] rounded-item border-0 bg-text-primary/85 px-[18px] text-title font-[500] text-bg-primary transition-colors hover:bg-text-primary disabled:cursor-default disabled:opacity-70";
const LOGO_SIZE = 34;
const REFRESH_ICON_SIZE = 18;

/** true when the about copy in any locale contains the search text */
function matchesAboutQuery(searchQuery: string | undefined): boolean {
  const query = searchQuery?.trim().toLowerCase();
  if (!query) return true;
  return ABOUT_SEARCH_KEYS.some((key) =>
    getTranslationsForAllLocales(key).some((text) =>
      text.toLowerCase().includes(query),
    ),
  );
}

/** line under the update button: client version plus the last check time when there is one */
function buildSummary(version: string, checkedAt: string | null): string {
  const client = `Client ${version}`;
  return checkedAt ? `${client} · ${checkedAt}` : client;
}

export function AboutTab({ searchQuery }: { searchQuery?: string }) {
  const { t } = useTranslation();
  const { appVersion, checkingUpdate, lastCheckedTime, handleCheckUpdates } =
    useAboutAppVersion();
  const visible = useMemo(() => matchesAboutQuery(searchQuery), [searchQuery]);

  if (!visible) return null;

  return (
    <div className={CARD_CLASS}>
      <AboutBackdrop />
      <div className="relative flex items-start justify-between">
        <div className="flex flex-col items-start gap-[8px]">
          <img
            src={logo}
            alt=""
            width={LOGO_SIZE}
            height={LOGO_SIZE}
            className={LOGO_CLASS}
            draggable={false}
          />
          <span className="font-montserrat text-[22px] font-[700] leading-none text-text-primary">
            {t("settings.about.air")}
          </span>
        </div>
        <span className={VERSION_CHIP_CLASS}>
          <span className={STATUS_DOT_CLASS} />v{appVersion}
        </span>
      </div>

      <div className="relative mt-auto flex flex-col items-start gap-[10px] pt-[40px]">
        <span className="text-body text-text-secondary select-none">
          {buildSummary(appVersion, lastCheckedTime)}
        </span>
        <button
          type="button"
          onClick={handleCheckUpdates}
          disabled={checkingUpdate}
          className={UPDATE_BUTTON_CLASS}
        >
          <Refresh1Line
            size={REFRESH_ICON_SIZE}
            className={checkingUpdate ? "animate-spin" : undefined}
          />
          {checkingUpdate
            ? t("settings.about.checking_updates")
            : t("settings.about.check_updates")}
        </button>
        <div className="mt-[18px]">
          <AboutTabLinks />
        </div>
      </div>
    </div>
  );
}
