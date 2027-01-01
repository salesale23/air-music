import { memo } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ChartBarFill,
  ChartBarLine,
  Compass2Fill,
  Compass2Line,
  GridFill,
  GridLine,
  Home7Fill,
  Home7Line,
  PlaylistFill,
  PlaylistLine,
  Settings3Fill,
  Settings3Line,
} from "@mingcute/react";
import { useModalStore } from "@/features/library";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";

interface AirMobileNavProps {
  onQueueToggle?: () => void;
  queueOpen?: boolean;
}

// nav item styling tokens
const ITEM_BASE_CLASS =
  "flex-1 flex flex-col items-center justify-center py-2 text-xs transition-colors cursor-pointer";
const ITEM_ACTIVE_CLASS = "text-accent-brand-text dark:text-accent-brand";
const ITEM_IDLE_CLASS = "text-text-secondary";
const NAV_CLASS =
  "md:hidden shrink-0 flex items-center bg-bg-surface border-t border-border-primary";
const SR_ONLY_CLASS = "sr-only";
const BUTTON_TYPE = "button";
const ICON_SIZE = 20;

// routes and the settings tab opened from the gear item
const ROUTE_HOME = "/";
const ROUTE_LIBRARY = "/library";
const ROUTE_STATS = "/stats";
const SETTINGS_TAB = "Appearance";

// translation keys for the items
const KEY_APP_NAME = "common.app_name";
const KEY_HOME = "common.sidebar.home";
const KEY_SEARCH = "common.sidebar.search";
const KEY_LIBRARY = "common.sidebar.library";
const KEY_STATS = "common.sidebar.stats";
const KEY_QUEUE = "player.queue";
const KEY_SETTINGS = "common.sidebar.settings";

function AirMobileNav({ onQueueToggle, queueOpen = false }: AirMobileNavProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const settingsOpen = useModalStore((state) => state.settingsOpen);
  const openSettings = useModalStore((state) => state.openSettings);
  const searchOpen = useModalStore((state) => state.searchOpen);
  const toggleSearch = useModalStore((state) => state.toggleSearch);

  const itemClass = (active: boolean) =>
    cn(ITEM_BASE_CLASS, active ? ITEM_ACTIVE_CLASS : ITEM_IDLE_CLASS);

  const navOpen = !settingsOpen;
  const onHome = pathname === ROUTE_HOME && navOpen;
  const onLibrary = pathname.startsWith(ROUTE_LIBRARY) && navOpen;
  const onStats = pathname.startsWith(ROUTE_STATS) && navOpen;

  const homeLabel = t(KEY_HOME);
  const searchLabel = t(KEY_SEARCH);
  const libraryLabel = t(KEY_LIBRARY);
  const statsLabel = t(KEY_STATS);
  const queueLabel = t(KEY_QUEUE);
  const settingsLabel = t(KEY_SETTINGS);

  return (
    <nav aria-label={t(KEY_APP_NAME)} className={NAV_CLASS}>
      <Link
        to={ROUTE_HOME}
        aria-label={homeLabel}
        className={itemClass(onHome)}
      >
        {onHome ? (
          <Home7Fill size={ICON_SIZE} />
        ) : (
          <Home7Line size={ICON_SIZE} />
        )}
        <span className={SR_ONLY_CLASS}>{homeLabel}</span>
      </Link>
      <button
        type={BUTTON_TYPE}
        onClick={toggleSearch}
        aria-label={searchLabel}
        className={itemClass(searchOpen)}
      >
        {searchOpen ? (
          <Compass2Fill size={ICON_SIZE} />
        ) : (
          <Compass2Line size={ICON_SIZE} />
        )}
        <span className={SR_ONLY_CLASS}>{searchLabel}</span>
      </button>
      <Link
        to={ROUTE_LIBRARY}
        aria-label={libraryLabel}
        className={itemClass(onLibrary)}
      >
        {onLibrary ? (
          <GridFill size={ICON_SIZE} />
        ) : (
          <GridLine size={ICON_SIZE} />
        )}
        <span className={SR_ONLY_CLASS}>{libraryLabel}</span>
      </Link>
      <Link
        to={ROUTE_STATS}
        aria-label={statsLabel}
        className={itemClass(onStats)}
      >
        {onStats ? (
          <ChartBarFill size={ICON_SIZE} />
        ) : (
          <ChartBarLine size={ICON_SIZE} />
        )}
        <span className={SR_ONLY_CLASS}>{statsLabel}</span>
      </Link>
      {onQueueToggle ? (
        <button
          type={BUTTON_TYPE}
          onClick={onQueueToggle}
          aria-label={queueLabel}
          aria-pressed={queueOpen}
          className={itemClass(queueOpen)}
        >
          {queueOpen ? (
            <PlaylistFill size={ICON_SIZE} />
          ) : (
            <PlaylistLine size={ICON_SIZE} />
          )}
          <span className={SR_ONLY_CLASS}>{queueLabel}</span>
        </button>
      ) : null}
      <button
        type={BUTTON_TYPE}
        onClick={() => openSettings(SETTINGS_TAB)}
        aria-label={settingsLabel}
        className={itemClass(settingsOpen)}
      >
        {settingsOpen ? (
          <Settings3Fill size={ICON_SIZE} />
        ) : (
          <Settings3Line size={ICON_SIZE} />
        )}
        <span className={SR_ONLY_CLASS}>{settingsLabel}</span>
      </button>
    </nav>
  );
}

export default memo(AirMobileNav);
