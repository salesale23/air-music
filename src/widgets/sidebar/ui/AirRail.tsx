import { memo } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  ChartBarFill,
  ChartBarLine,
  Compass2Fill,
  Compass2Line,
  GridFill,
  GridLine,
  HeartFill,
  Home7Fill,
  Home7Line,
  PlaylistLine,
  Settings3Fill,
  Settings3Line,
} from "@mingcute/react";
import airMark from "@/assets/logo-mark.png";
import { useAuthStore } from "@/features/auth";
import {
  useModalStore,
  usePlaylistsList,
  useSidebarPrefsStore,
} from "@/features/library";
import { useLikesCover } from "@/features/library/hooks/useLikesCover";
import CoverImage from "@/features/covers/ui/CoverImage";
import { useTranslation } from "@/languages";
import { Tooltip, UserAvatar } from "@/shared/ui";
import { cn } from "@/shared/lib";

// class lists and tooltip placement shared by the collapsed navigation rail
const RAIL_ITEM_BASE_CLASS =
  "flex h-11 w-11 items-center justify-center rounded-control transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand cursor-pointer";
const RAIL_ITEM_ACTIVE_CLASS = "bg-bg-elevated text-text-primary";
const RAIL_ITEM_IDLE_CLASS =
  "text-text-secondary hover:bg-fill hover:text-text-primary";
const RAIL_CLASS =
  "hidden md:flex w-20 shrink-0 h-full bg-bg-surface border-r border-border-primary flex-col items-center justify-between py-6 px-2 overflow-y-auto";
const RAIL_TOP_CLASS = "flex flex-col items-center gap-6 w-full";
const BRAND_LINK_CLASS =
  "flex flex-col items-center gap-1 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand rounded-control p-1 cursor-pointer";
const BRAND_BADGE_CLASS =
  "w-10 h-10 rounded-control bg-bg-elevated border border-border-primary flex items-center justify-center group-hover:border-accent-brand transition-colors overflow-hidden";
const BRAND_LOGO_CLASS =
  "theme-logo h-[26px] w-[26px] rounded-[7px] select-none";
const BRAND_LABEL_CLASS = "text-[11px] leading-4 text-text-secondary";
const NAV_CLASS = "flex flex-col items-center gap-2 w-full";
const DIVIDER_CLASS = "w-8 h-px bg-border-primary";
const ACCOUNT_BUTTON_CLASS =
  "w-10 h-10 rounded-full overflow-hidden border border-border-primary hover:border-accent-brand transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand cursor-pointer shrink-0 mt-4 bg-bg-elevated";
const AVATAR_CLASS = "rounded-full";
const LIBRARY_BLOCK_CLASS = "flex flex-col items-center gap-2";
const LIKED_TILE_CLASS =
  "w-10 h-10 rounded-control bg-accent-brand/20 ring-1 ring-accent-brand/40 text-accent-brand-text dark:text-accent-brand flex items-center justify-center transition-transform duration-150 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand cursor-pointer overflow-hidden";
const LIKED_COVER_CLASS = "h-full w-full object-cover select-none";
const PINNED_TILE_CLASS =
  "relative w-10 h-10 shrink-0 rounded-control overflow-hidden border border-border-primary transition-transform duration-150 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand cursor-pointer bg-bg-elevated flex items-center justify-center";
const PINNED_ART_CLASS = "object-cover";
const PINNED_ART_SIZES = "40px";
const TIP_PROPS = { side: "right", sideOffset: 12 } as const;
const LIKED_PLAYLIST_HREF = "/library/playlist?id=likes";

function navItemClass(active: boolean) {
  return cn(
    RAIL_ITEM_BASE_CLASS,
    active ? RAIL_ITEM_ACTIVE_CLASS : RAIL_ITEM_IDLE_CLASS,
  );
}

function AirRail() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const settingsOpen = useModalStore((state) => state.settingsOpen);
  const openSettings = useModalStore((state) => state.openSettings);
  const searchOpen = useModalStore((state) => state.searchOpen);
  const toggleSearch = useModalStore((state) => state.toggleSearch);
  const user = useAuthStore((state) => state.user);
  const displayName =
    user?.displayName || user?.username || user?.email?.split("@")[0] || "";
  const avatarUrl = user?.avatarUrl ?? undefined;

  const homeActive = pathname === "/" && !settingsOpen;
  const exploreActive = searchOpen;
  const libraryActive = pathname.startsWith("/library") && !settingsOpen;
  const statsActive = pathname.startsWith("/stats") && !settingsOpen;
  const appName = t("common.app_name");

  return (
    <aside aria-label={appName} className={RAIL_CLASS}>
      <div className={RAIL_TOP_CLASS}>
        <Link
          to="/"
          aria-label={appName}
          draggable={false}
          className={BRAND_LINK_CLASS}
        >
          <div className={BRAND_BADGE_CLASS}>
            <img
              src={airMark}
              alt=""
              width={26}
              height={26}
              draggable={false}
              className={BRAND_LOGO_CLASS}
            />
          </div>
          <span className={BRAND_LABEL_CLASS}>{appName}</span>
        </Link>

        <nav className={NAV_CLASS} aria-label={appName}>
          <Tooltip content={t("common.sidebar.home")} {...TIP_PROPS}>
            <NavLink
              to="/"
              aria-label={t("common.sidebar.home")}
              aria-current={homeActive ? "page" : undefined}
              title={t("common.sidebar.home")}
              className={navItemClass(homeActive)}
            >
              {homeActive ? <Home7Fill size={22} /> : <Home7Line size={22} />}
            </NavLink>
          </Tooltip>

          <Tooltip content={t("common.sidebar.search")} {...TIP_PROPS}>
            <button
              type="button"
              onClick={toggleSearch}
              aria-label={t("common.sidebar.search")}
              aria-pressed={searchOpen}
              title={t("common.sidebar.search")}
              className={navItemClass(exploreActive)}
            >
              {exploreActive ? (
                <Compass2Fill size={22} />
              ) : (
                <Compass2Line size={22} />
              )}
            </button>
          </Tooltip>

          <Tooltip content={t("common.sidebar.library")} {...TIP_PROPS}>
            <NavLink
              to="/library"
              aria-label={t("common.sidebar.library")}
              aria-current={libraryActive ? "page" : undefined}
              title={t("common.sidebar.library")}
              className={navItemClass(libraryActive)}
            >
              {libraryActive ? <GridFill size={22} /> : <GridLine size={22} />}
            </NavLink>
          </Tooltip>

          <Tooltip content={t("common.sidebar.stats")} {...TIP_PROPS}>
            <NavLink
              to="/stats"
              aria-label={t("common.sidebar.stats")}
              aria-current={statsActive ? "page" : undefined}
              title={t("common.sidebar.stats")}
              className={navItemClass(statsActive)}
            >
              {statsActive ? (
                <ChartBarFill size={22} />
              ) : (
                <ChartBarLine size={22} />
              )}
            </NavLink>
          </Tooltip>

          <Tooltip content={t("common.sidebar.settings")} {...TIP_PROPS}>
            <button
              type="button"
              onClick={() => openSettings("Appearance")}
              aria-label={t("common.sidebar.settings")}
              aria-current={settingsOpen ? "page" : undefined}
              title={t("common.sidebar.settings")}
              className={navItemClass(settingsOpen)}
            >
              {settingsOpen ? (
                <Settings3Fill size={22} />
              ) : (
                <Settings3Line size={22} />
              )}
            </button>
          </Tooltip>
        </nav>

        <div className={DIVIDER_CLASS} />

        <AirRailLibrary />
      </div>

      {user ? (
        <button
          type="button"
          onClick={() => openSettings("Account")}
          aria-label={t("common.account")}
          title={displayName}
          className={ACCOUNT_BUTTON_CLASS}
        >
          <UserAvatar
            user={{
              displayName,
              username: user.username ?? undefined,
              avatarUrl,
            }}
            size={40}
            className={AVATAR_CLASS}
          />
        </button>
      ) : null}
    </aside>
  );
}

function AirRailLibrary() {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const likesCover = useLikesCover();
  const playlists = usePlaylistsList();
  const pinnedIds = useSidebarPrefsStore((state) => state.pinnedPlaylistIds);
  const current = pathname + search;
  const pinned = (playlists.data?.playlists ?? [])
    .filter((playlist) => pinnedIds.includes(playlist.id))
    .slice(0, 3);

  return (
    <div className={LIBRARY_BLOCK_CLASS} aria-label={t("library.liked_songs")}>
      <Tooltip content={t("library.liked_songs")} {...TIP_PROPS}>
        <Link
          to={LIKED_PLAYLIST_HREF}
          aria-label={t("library.liked_songs")}
          aria-current={current === LIKED_PLAYLIST_HREF ? "page" : undefined}
          title={t("library.liked_songs")}
          draggable={false}
          className={LIKED_TILE_CLASS}
        >
          {likesCover ? (
            <img
              src={likesCover}
              alt=""
              draggable={false}
              className={LIKED_COVER_CLASS}
            />
          ) : (
            <HeartFill size={18} />
          )}
        </Link>
      </Tooltip>
      {pinned.map((playlist) => {
        const href = `/library/playlist?id=${encodeURIComponent(playlist.id)}`;
        const coverUri = playlist.coverUrl
          ? playlist.coverUrl
          : playlist.coverUrls?.[0];
        return (
          <Tooltip key={playlist.id} content={playlist.title} {...TIP_PROPS}>
            <Link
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
                  sizes={PINNED_ART_SIZES}
                  className={PINNED_ART_CLASS}
                  draggable={false}
                  unoptimized
                />
              ) : (
                <PlaylistLine size={18} className="text-text-tertiary" />
              )}
            </Link>
          </Tooltip>
        );
      })}
    </div>
  );
}

export default memo(AirRail);
