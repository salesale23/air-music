import { memo } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/features/auth";
import {
  useModalStore,
  usePlaylistsList,
  useSidebarPrefsStore,
} from "@/features/library";
import CoverImage from "@/features/covers/ui/CoverImage";
import { useTranslation } from "@/languages";
import {
  DropdownMenu,
  SlidingPill,
  SLIDING_PILL_SPRING,
  UserAvatar,
} from "@/shared/ui";
import { cn } from "@/shared/lib";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import WindowButtons from "@/features/navigation/ui/WindowControls";

// class lists for the redesign command bar
const BAR_CLASS =
  "flex h-full w-full items-center justify-between gap-3 px-4 sm:px-6 select-none";
const BRAND_CLASS =
  "group flex items-center gap-2 shrink-0 rounded-rd-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const BRAND_TILE_CLASS =
  "flex h-9 w-9 items-center justify-center rounded-rd-md bg-rd-surface-container border border-rd-outline-variant text-rd-on-surface transition-[translate,scale,background-color,border-color] duration-300 ease-rd-enter group-hover:scale-105 group-hover:-rotate-3 group-hover:border-rd-accent group-active:scale-95";
const BRAND_NAME_CLASS =
  "font-rd-display rd-wide text-rd-headline-md text-rd-on-surface";
const PILL_CLASS =
  "hidden lg:flex items-center gap-1 px-2 py-1 rounded-rd-sm bg-rd-surface-low border border-rd-outline-variant";
const PILL_DOT_CLASS = "h-1.5 w-1.5 rounded-full bg-rd-accent";
const NAV_CLASS =
  "flex items-center gap-1 p-1 rounded-full bg-rd-surface-low border border-rd-outline-variant shrink-0";
// the active pill is a SlidingPill gliding between the items; labels turn to
// the on-primary colour slightly late (delay-75) so they stay readable while
// the pill is still travelling across
const NAV_ITEM_BASE =
  "relative inline-flex items-center gap-1 px-2.5 lg:px-4 py-1 rounded-full font-rd-display text-rd-label-lg whitespace-nowrap transition-colors duration-[120ms] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const NAV_ITEM_ACTIVE = "text-rd-on-primary delay-75";
const NAV_ITEM_IDLE =
  "text-rd-on-surface-variant hover:text-rd-on-surface hover:bg-rd-surface-container";
const NAV_PILL_CLASS =
  "rounded-full bg-rd-primary shadow-[0_6px_18px_-8px_rgba(6,5,13,0.55)]";
const RIGHT_CLASS = "flex items-center gap-2 shrink-0";
const PINNED_GROUP_CLASS =
  "hidden xl:flex items-center gap-1 pr-2 border-r border-rd-outline-variant";
const LIKED_TILE_CLASS =
  "flex h-8 w-8 items-center justify-center rounded-rd-sm bg-rd-secondary-container text-rd-on-secondary-container transition-transform duration-[120ms] hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const PINNED_TILE_CLASS =
  "relative h-8 w-8 overflow-hidden rounded-rd-sm border border-rd-outline-variant bg-rd-surface-container transition-transform duration-[120ms] hover:scale-105 flex items-center justify-center";
const AVATAR_BUTTON_CLASS =
  "flex h-9 w-9 items-center justify-center overflow-hidden rounded-full border border-rd-outline-variant bg-rd-surface-container text-rd-on-surface-variant cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const CONTROLS_GROUP_CLASS =
  "flex items-center gap-0.5 shrink-0 pointer-events-auto pl-1";
const LIKED_HREF = "/library/playlist?id=likes";
const BRAND_PATH =
  "M12 3L4.5 20H8.2L9.9 15.8H14.1L15.8 20H19.5L12 3ZM10.8 12.8L12 9.5L13.2 12.8H10.8Z";
const ICON_PX = 18;

function RdTopBar() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const settingsOpen = useModalStore((state) => state.settingsOpen);
  const openSettings = useModalStore((state) => state.openSettings);
  const searchOpen = useModalStore((state) => state.searchOpen);
  const toggleSearch = useModalStore((state) => state.toggleSearch);
  const user = useAuthStore((state) => state.user);
  const displayName =
    user?.displayName || user?.username || user?.email?.split("@")[0] || "";
  const avatarUrl = user?.avatarUrl ?? undefined;
  const appName = t("common.app_name");

  const homeActive = pathname === "/" && !settingsOpen && !searchOpen;
  const libraryActive = pathname.startsWith("/library") && !settingsOpen;

  // one highlight at a time: when the search panel is open it owns the pill on
  // the Library page too, so only one item ever looks active
  const activeNav: "home" | "search" | "library" | "settings" | null = homeActive
    ? "home"
    : settingsOpen
      ? "settings"
      : searchOpen
        ? "search"
        : libraryActive
          ? "library"
          : null;
  const navClass = (key: "home" | "search" | "library" | "settings") =>
    cn(NAV_ITEM_BASE, activeNav === key ? NAV_ITEM_ACTIVE : NAV_ITEM_IDLE);
  const navPill = (key: "home" | "search" | "library" | "settings") =>
    activeNav === key ? (
      <SlidingPill
        layoutId="rd-topnav-pill"
        className={NAV_PILL_CLASS}
        transition={SLIDING_PILL_SPRING}
      />
    ) : null;

  const accountItems = [
    {
      id: "account",
      label: t("common.account"),
      icon: <RdIcon name="person" size={18} />,
      onClick: () => openSettings("Account"),
    },
    {
      id: "stats",
      label: t("common.sidebar.stats"),
      icon: <RdIcon name="bar_chart" size={18} />,
      onClick: () => navigate("/stats"),
    },
    {
      id: "settings",
      label: t("common.sidebar.settings"),
      icon: <RdIcon name="settings" size={18} />,
      onClick: () => openSettings("Appearance"),
    },
  ];

  return (
    <div className={BAR_CLASS}>
      <div className="flex items-center gap-3 shrink-0">
        <Link
          to="/"
          aria-label={appName}
          draggable={false}
          className={BRAND_CLASS}
        >
          <span className={BRAND_TILE_CLASS}>
            <svg
              width={ICON_PX}
              height={ICON_PX}
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path d={BRAND_PATH} fill="currentColor" />
            </svg>
          </span>
          <span className={BRAND_NAME_CLASS}>{appName}</span>
        </Link>
        <div className={PILL_CLASS} aria-hidden="true">
          <span className={PILL_DOT_CLASS} />
        </div>
      </div>

      <nav aria-label={appName} className={NAV_CLASS}>
        <NavLink
          to="/"
          aria-label={t("common.sidebar.home")}
          aria-current={homeActive ? "page" : undefined}
          title={t("common.sidebar.home")}
          className={navClass("home")}
        >
          {navPill("home")}
          <RdIcon
            name="home"
            size={ICON_PX}
            filled={homeActive}
            className="relative"
          />
          <span className="relative hidden lg:inline">
            {t("common.sidebar.home")}
          </span>
        </NavLink>

        <button
          type="button"
          data-search-trigger
          onClick={toggleSearch}
          aria-label={t("common.sidebar.search")}
          aria-pressed={searchOpen}
          title={t("common.sidebar.search")}
          className={navClass("search")}
        >
          {navPill("search")}
          <RdIcon
            name="explore"
            size={ICON_PX}
            filled={searchOpen}
            className="relative"
          />
          <span className="relative hidden lg:inline">
            {t("common.sidebar.search")}
          </span>
        </button>

        <NavLink
          to="/library"
          aria-label={t("common.sidebar.library")}
          aria-current={libraryActive ? "page" : undefined}
          title={t("common.sidebar.library")}
          className={navClass("library")}
        >
          {navPill("library")}
          <RdIcon
            name="library_music"
            size={ICON_PX}
            filled={libraryActive}
            className="relative"
          />
          <span className="relative hidden lg:inline">
            {t("common.sidebar.library")}
          </span>
        </NavLink>

        <button
          type="button"
          onClick={() => openSettings("Appearance")}
          aria-label={t("common.sidebar.settings")}
          aria-pressed={settingsOpen}
          title={t("common.sidebar.settings")}
          className={navClass("settings")}
        >
          {navPill("settings")}
          <RdIcon
            name="settings"
            size={ICON_PX}
            filled={settingsOpen}
            className="relative"
          />
          <span className="relative hidden lg:inline">
            {t("common.sidebar.settings")}
          </span>
        </button>
      </nav>

      <div className={RIGHT_CLASS}>
        <RdPinnedShortcuts />
        <DropdownMenu
          items={accountItems}
          align="end"
          trigger={
            <button
              type="button"
              aria-label={t("common.account")}
              aria-haspopup="menu"
              title={displayName || t("common.account")}
              className={AVATAR_BUTTON_CLASS}
            >
              {user ? (
                <UserAvatar
                  user={{
                    displayName,
                    username: user.username ?? undefined,
                    avatarUrl,
                  }}
                  size={34}
                  className="rounded-full"
                />
              ) : (
                <RdIcon name="person" size={20} />
              )}
            </button>
          }
        />
        <div
          data-no-window-drag
          data-window-controls
          data-no-tooltip="true"
          className={CONTROLS_GROUP_CLASS}
        >
          <WindowButtons bare tone="rd" />
        </div>
      </div>
    </div>
  );
}

function RdPinnedShortcuts() {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const playlists = usePlaylistsList();
  const pinnedIds = useSidebarPrefsStore((state) => state.pinnedPlaylistIds);
  const current = pathname + search;
  const pinned = (playlists.data?.playlists ?? [])
    .filter((playlist) => pinnedIds.includes(playlist.id))
    .slice(0, 2);

  return (
    <div className={PINNED_GROUP_CLASS} aria-label={t("common.sidebar.library")}>
      <Link
        to={LIKED_HREF}
        aria-label={t("library.liked_songs")}
        aria-current={current === LIKED_HREF ? "page" : undefined}
        title={t("library.liked_songs")}
        draggable={false}
        className={LIKED_TILE_CLASS}
      >
        <RdIcon name="favorite" size={16} filled />
      </Link>
      {pinned.map((playlist) => {
        const href = "/library/playlist?id=" + encodeURIComponent(playlist.id);
        const coverUri = playlist.coverUrl
          ? playlist.coverUrl
          : playlist.coverUrls?.[0];
        return (
          <Link
            key={playlist.id}
            to={href}
            aria-label={playlist.title}
            aria-current={current === href ? "page" : undefined}
            title={playlist.title}
            draggable={false}
            className={PINNED_TILE_CLASS}
          >
            {coverUri ? (
              <CoverImage
                src={coverUri}
                alt=""
                fill
                sizes="32px"
                className="object-cover"
                draggable={false}
                unoptimized
              />
            ) : (
              <RdIcon name="playlist_play" size={16} />
            )}
          </Link>
        );
      })}
    </div>
  );
}

export default memo(RdTopBar);
