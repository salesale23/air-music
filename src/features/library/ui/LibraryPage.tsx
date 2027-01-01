import { useNavigate as useRouteNavigate } from "react-router-dom";
import {
  useCallback as useCb,
  useEffect as useEff,
  useMemo as useMem,
  useRef as useBox,
  useState as useS,
} from "react";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import LibControls from "./LibraryControls";
import GridView, { LibraryGridSkeleton as GridSkeleton } from "./LibraryGrid";
import TabBar from "./LibraryTabs";
import type {
  LibraryItemViewModel as LibraryEntry,
  LibraryTab as LibTab,
  LibraryViewMode as ViewMode,
} from "../types";
import {
  usePlaylistsList as usePlaylistQuery,
  useExternalItems as useExternalList,
  useLikedTrackCount as useLikedCountQuery,
  useYoutubeLibraryItems as useYoutubeItems,
} from "../hooks";
import { useTranslation as useTr } from "@/languages";
import { useModalStore as useModals } from "../store/modalStore";
import MenuPopover from "@/shared/ui/DropdownMenu";
import { genreLabel as genreName } from "@/shared/data/genres";
import {
  playlistHasGenre as playlistMatchesGenre,
  usePlaylistGenresSnapshot as useGenreSnapshot,
} from "@/shared/storage/playlistGenres";
import { PAGE_SCROLL_PLAIN_CLASS as SCROLL_SHELL } from "@/shared/ui";
import { HistoryNavIsland } from "@/widgets/header/ui/HistoryNavIsland";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { useContextMenu as useCardMenu } from "@/shared/hooks";
import { useImportStore as useImportJobStore } from "../store/importStore";
import ImportingCard from "./ImportingPlaylistCard";
import { LocalFilesCard as LocalFilesTile } from "../local";
import {
  CachedSongsCard as CachedSongsTile,
  useCachedTracksStore as useCachedStore,
} from "../cached";
import {
  pinnedFirst as placePinnedFirst,
  useSidebarPrefsStore as useSidebarPrefs,
} from "../store/sidebarPrefsStore";
import { SidebarVisibilityMenu as VisibilityToggle } from "./SidebarVisibilityMenu";
import {
  LIB_ACCENT_TAG_CLASS,
  LIB_CARD_CLASS,
  LIB_COVER_CLASS,
  LIB_EMPTY_COPY_CLASS,
  LIB_EMPTY_HEADING_CLASS,
  LIB_EMPTY_PAGE_CLASS,
  LIB_GHOST_BTN_CLASS,
  LIB_ROW_CLASS,
  LIB_ROW_COVER_CLASS,
  LIB_ROW_MAIN_CLASS,
  LIB_SHIMMER_CLASS,
  LIB_SUBTITLE_MONO_CLASS,
  LIB_TEXT_STACK_CLASS,
  LIB_TILE_ICON_CLASS,
  LIB_TITLE_CLASS,
} from "./libraryRdClasses";

// Paging, persistence key and timings used by the library page.
const PAGE_STEP = 24;
const STORED_VIEW_KEY = "air_library_view_mode";
const MORE_DELAY_MS = 190;
const SEARCH_WAIT_MS = 220;
const SENTINEL_MARGIN = "900px 0px";

// Page column and rows of the redesigned Library (same column as Home).
const PAGE_SHELL = `${SCROLL_SHELL} relative font-rd-display text-rd-on-surface`;
const CONTENT_COLUMN =
  "mx-auto flex w-full max-w-7xl flex-col gap-gutter-lg px-4 pb-40 pt-gutter-md sm:px-6 lg:px-8";
const TOP_ROW = "flex items-center justify-between gap-gutter-md";
const ARCHIVE_LABEL =
  "truncate font-rd-mono text-rd-mono-sm uppercase tracking-widest text-rd-on-surface-variant";
const TOOLBAR_ROW =
  "flex flex-wrap items-center justify-between gap-gutter-md border-b border-rd-outline-variant pb-gutter-md";
const LOAD_ERROR_NOTE =
  "mb-gutter-md font-rd-display text-rd-body-md text-rd-error";
const LIKED_TILE_ICON_SIZE = 52;
const LIKED_ROW_ICON_SIZE = 22;
// Out of flow so the inline menu anchor does not add a text line under the card.
const MENU_ANCHOR_CLASS = "pointer-events-none absolute left-0 top-0 h-0 w-0";
const ROW_TILE_ICON_CLASS = "pointer-events-none text-[#F4F3FF]";
const VISUALLY_HIDDEN = "sr-only";
// Grid transition: the old result set sinks away quickly, the new one rises in
// (a short wait so switching tabs does not feel sluggish while searching).
const GRID_ENTER = { opacity: 0, y: 14 };
const GRID_REST = { opacity: 1, y: 0 };
const GRID_EXIT = {
  opacity: 0,
  y: -8,
  transition: { duration: 0.1, ease: "easeIn" as const },
};
const GRID_TRANSITION = {
  duration: 0.24,
  ease: [0.22, 1, 0.36, 1] as [number, number, number, number],
};

// Tab identifiers shared between state, url params and filters.
const TAB_ALL = "all" as const;
const TAB_PLAYLISTS = "playlists" as const;
const TAB_ALBUMS = "albums" as const;
const TAB_ARTISTS = "artists" as const;
const TAB_CHOICES: readonly string[] = [
  TAB_ALL,
  TAB_PLAYLISTS,
  TAB_ALBUMS,
  TAB_ARTISTS,
];

// External item kinds requested from the library hooks.
const KIND_ALBUM = "album" as const;
const KIND_ARTIST = "artist" as const;
const KIND_PLAYLIST = "playlist" as const;

// Stored view mode values.
const VIEW_GRID = "grid" as const;
const VIEW_LIST = "list" as const;

// Key names for prepended cards and import statuses that mean work is active.
const LIKES_KEY = "likes-playlist-card";
const CACHED_KEY = "cached-songs-card";
const LOCAL_KEY = "local-files-card";
const BUSY_IMPORT_STATUSES: readonly string[] = [
  "queued",
  "running",
  "finalizing",
  "awaiting_decision",
];

const LIKED_ROUTE = "/library/playlist?id=likes";
const LIKED_EXPORT_ID = "export-liked";
const NO_QUERY = "";

interface TabSlice {
  query: string;
  visibleCount: number;
  loadingMore: boolean;
}

type TabStateMap = Record<LibTab, TabSlice>;

function freshTabSlice(): TabSlice {
  return {
    query: NO_QUERY,
    visibleCount: PAGE_STEP,
    loadingMore: false,
  };
}

const START_STATE: TabStateMap = {
  all: freshTabSlice(),
  playlists: freshTabSlice(),
  albums: freshTabSlice(),
  artists: freshTabSlice(),
};

function newestFirst(items: LibraryEntry[]): LibraryEntry[] {
  return [...items].sort(
    (a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime(),
  );
}

function initialViewMode(): ViewMode {
  if (typeof window === "undefined") return VIEW_GRID;
  const stored = localStorage.getItem(STORED_VIEW_KEY);
  return stored === VIEW_GRID || stored === VIEW_LIST ? stored : VIEW_GRID;
}

interface LoadingFlags {
  activeTab: LibTab;
  albumsLoading: boolean;
  artistsLoading: boolean;
  playlistsLoading: boolean;
  externalPlaylistsLoading: boolean;
  hasAlbumItems: boolean;
  hasArtistItems: boolean;
  hasPlaylistItems: boolean;
}

function checkInitialLoading(flags: LoadingFlags): boolean {
  const {
    activeTab: tab,
    albumsLoading: albumsPending,
    artistsLoading: artistsPending,
    playlistsLoading: ownedPending,
    externalPlaylistsLoading: externalPending,
    hasAlbumItems: hasAlbums,
    hasArtistItems: hasArtists,
    hasPlaylistItems: hasPlaylists,
  } = flags;
  const playlistPending = ownedPending || externalPending;
  const anythingPending = playlistPending || albumsPending || artistsPending;
  switch (tab) {
    case TAB_ALBUMS:
      return albumsPending && !hasAlbums;
    case TAB_ARTISTS:
      return artistsPending && !hasArtists;
    case TAB_PLAYLISTS:
      return !hasPlaylists && playlistPending;
    default:
      return !hasPlaylists && !hasAlbums && !hasArtists && anythingPending;
  }
}

type TrFn = ReturnType<typeof useTr> extends { t: infer F } ? F : never;

function likedMenuEntries(tr: TrFn) {
  return [
    {
      id: LIKED_EXPORT_ID,
      label: tr("export.menu"),
      icon: <RdIcon name="download" size={16} />,
      onClick: () =>
        useModals
          .getState()
          .openExport({ title: tr("library.liked_songs"), isLiked: true }),
    },
  ];
}

function usePersistedView(): [ViewMode, (mode: ViewMode) => void] {
  const [viewMode, setViewMode] = useS<ViewMode>(initialViewMode);
  const changeView = useCb((mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem(STORED_VIEW_KEY, mode);
  }, []);
  return [viewMode, changeView];
}

function useUrlTab(applyTab: (tab: LibTab) => void) {
  useEff(() => {
    if (typeof window === "undefined") return;
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (requested && TAB_CHOICES.includes(requested)) {
      applyTab(requested as LibTab);
    }
  }, [applyTab]);
}

interface LikesCardProps {
  count?: number;
  isLoading?: boolean;
  onClick: () => void;
  viewMode?: ViewMode;
}

/**
 * Liked songs shelf: a gradient tile with a filled heart in grid view and a
 * regular list row with a small gradient tile in list view.
 */
function LikesPlaylistCard({
  count,
  isLoading,
  onClick,
  viewMode = VIEW_GRID,
}: LikesCardProps) {
  const { t: tr } = useTr();
  const menu = useCardMenu();
  const menuItems = likedMenuEntries(tr);
  const menuNode = (
    <MenuPopover
      trigger={<span />}
      items={menuItems}
      open={menu.open}
      onOpenChange={menu.onOpenChange}
      position={menu.position}
    />
  );
  const ready = !isLoading && count !== undefined;
  const countText = ready ? tr("common.songs", { count }) : null;
  const title = tr("library.liked_songs");

  const menuAnchor = <div className={MENU_ANCHOR_CLASS}>{menuNode}</div>;

  if (viewMode === VIEW_LIST) {
    return (
      <div onContextMenu={menu.onContextMenu} className="relative">
        <div onClick={onClick} className={LIB_ROW_CLASS}>
          <div className={LIB_ROW_MAIN_CLASS}>
            <div className={`${LIB_ROW_COVER_CLASS} rd-tile-liked`}>
              <RdIcon
                name="favorite"
                filled
                size={LIKED_ROW_ICON_SIZE}
                className={ROW_TILE_ICON_CLASS}
              />
            </div>

            <div className={LIB_TEXT_STACK_CLASS}>
              <h3 className={LIB_TITLE_CLASS} title={title}>
                {title}
              </h3>
              {countText === null ? (
                <span className={LIB_SHIMMER_CLASS} />
              ) : (
                <p className={LIB_SUBTITLE_MONO_CLASS}>
                  <span className="truncate">{countText}</span>
                </p>
              )}
            </div>
          </div>
        </div>
        {menuAnchor}
      </div>
    );
  }

  return (
    <div onContextMenu={menu.onContextMenu} className="relative">
      <div onClick={onClick} className={LIB_CARD_CLASS} draggable={false}>
        <div
          className={`${LIB_COVER_CLASS} rd-tile-liked flex items-center justify-center`}
        >
          <RdIcon
            name="favorite"
            filled
            size={LIKED_TILE_ICON_SIZE}
            className={LIB_TILE_ICON_CLASS}
          />
        </div>
        <div className={LIB_TEXT_STACK_CLASS}>
          <span className={LIB_TITLE_CLASS} title={title}>
            {title}
          </span>
          {countText === null ? (
            <span className={LIB_SHIMMER_CLASS} />
          ) : (
            <span className={LIB_SUBTITLE_MONO_CLASS}>
              <span className="truncate">{countText}</span>
            </span>
          )}
        </div>
      </div>
      {menuAnchor}
    </div>
  );
}

/** Shown on the playlist tabs when the chosen genre has no playlists yet. */
function GenreFilterEmptyState({
  genre,
  onClear,
}: {
  genre: string;
  onClear: () => void;
}) {
  const { t: tr } = useTr();
  return (
    <div className={LIB_EMPTY_PAGE_CLASS}>
      <div className="flex max-w-[360px] flex-col items-center gap-gutter-xs">
        <span className={LIB_ACCENT_TAG_CLASS}>
          <RdIcon name="filter_list" size={14} />
          <span>{genreName(genre)}</span>
        </span>
        <h3 className={LIB_EMPTY_HEADING_CLASS}>
          {tr("library.genre_filter.empty_title")}
        </h3>
        <p className={LIB_EMPTY_COPY_CLASS}>
          {tr("library.genre_filter.empty_desc")}
        </p>
      </div>
      <button type="button" onClick={onClear} className={LIB_GHOST_BTN_CLASS}>
        <RdIcon name="close" size={16} />
        <span>{tr("library.genre_filter.clear")}</span>
      </button>
    </div>
  );
}

function LibraryScreen() {
  const navigate = useRouteNavigate();
  const { t: tr } = useTr();
  const [activeTab, setActiveTab] = useS<LibTab>(TAB_ALL);
  const [stateByTab, setStateByTab] = useS<TabStateMap>(START_STATE);
  const [debouncedQuery, setDebouncedQuery] = useS(NO_QUERY);
  const [genreFilter, setGenreFilter] = useS<string | null>(null);
  const playlistGenres = useGenreSnapshot();
  const [viewMode, handleViewModeChange] = usePersistedView();

  const scrollBox = useBox<HTMLDivElement | null>(null);
  const timerBox = useBox<number | null>(null);
  const observerBox = useBox<IntersectionObserver | null>(null);

  const activeState = stateByTab[activeTab];
  const hasSearchQuery = activeState.query.trim().length > 0;

  const {
    data: playlistsData,
    error: playlistsError,
    isLoading: playlistsLoading,
  } = usePlaylistQuery();

  const { data: albumItems = [], isLoading: albumsLoading } =
    useExternalList(KIND_ALBUM);
  const { data: artistItems = [], isLoading: artistsLoading } =
    useExternalList(KIND_ARTIST);
  const {
    data: externalPlaylistItems = [],
    isLoading: externalPlaylistsLoading,
  } = useExternalList(KIND_PLAYLIST);
  const youtubeItems = useYoutubeItems();
  const youtubePlaylistItems = useMem(
    () => youtubeItems.filter((item) => item.kind === KIND_PLAYLIST),
    [youtubeItems],
  );
  const youtubeAlbumItems = useMem(
    () => youtubeItems.filter((item) => item.kind === KIND_ALBUM),
    [youtubeItems],
  );
  const showCachedSongs = useCachedStore((s) => s.visibleOnline);
  const pinnedIds = useSidebarPrefs((s) => s.pinnedPlaylistIds);
  const sidebarShowsCached = useSidebarPrefs((s) => s.showCached);
  const sidebarShowsLocal = useSidebarPrefs((s) => s.showLocal);
  const setSidebarShowsCached = useSidebarPrefs((s) => s.setShowCached);
  const setSidebarShowsLocal = useSidebarPrefs((s) => s.setShowLocal);
  const { data: likedCount, isLoading: likedCountLoading } =
    useLikedCountQuery();
  const openCreatePlaylist = useModals((s) => s.openCreatePlaylist);

  const playlistItems: LibraryEntry[] = useMem(() => {
    if (!playlistsData) return [];
    return (playlistsData.playlists ?? []).map((playlist) => ({
      id: playlist.id,
      title: playlist.title,
      subtitle: tr("common.tracks", { count: playlist.trackCount }),
      imageUrl: playlist.coverUrl || NO_QUERY,
      coverUrls: playlist.coverUrls,
      kind: KIND_PLAYLIST,
      isOwned: true,
      isPublic: playlist.isPublic,
      href: `/library/playlist?id=${encodeURIComponent(playlist.id)}`,
      addedAt:
        playlist.updatedAt || playlist.createdAt || new Date().toISOString(),
    }));
  }, [playlistsData, tr]);

  const hasPlaylistItems =
    playlistItems.length > 0 ||
    externalPlaylistItems.length > 0 ||
    youtubePlaylistItems.length > 0;
  const hasAlbumItems = albumItems.length > 0 || youtubeAlbumItems.length > 0;
  const hasArtistItems = artistItems.length > 0;

  // Hold the skeleton only while the visible tab has nothing to show yet:
  // whichever list answers first paints its cards, and the rest fill in as
  // they arrive instead of waiting on the slowest request.
  const initialLoading = checkInitialLoading({
    activeTab,
    albumsLoading,
    artistsLoading,
    playlistsLoading,
    externalPlaylistsLoading,
    hasAlbumItems,
    hasArtistItems,
    hasPlaylistItems,
  });

  const localItems = useMem<LibraryEntry[]>(() => [], []);
  const localPlaylistItems = useMem(
    () => localItems.filter((item) => item.kind === KIND_PLAYLIST),
    [localItems],
  );
  const localAlbumItems = useMem(
    () => localItems.filter((item) => item.kind === KIND_ALBUM),
    [localItems],
  );
  const localArtistItems = useMem(
    () => localItems.filter((item) => item.kind === KIND_ARTIST),
    [localItems],
  );

  useUrlTab(setActiveTab);

  const filteredItems = useMem(() => {
    const sourcesByTab: Record<LibTab, LibraryEntry[]> = {
      [TAB_ALL]: [
        ...localItems,
        ...playlistItems,
        ...externalPlaylistItems,
        ...youtubePlaylistItems,
        ...albumItems,
        ...youtubeAlbumItems,
        ...artistItems,
      ],
      [TAB_PLAYLISTS]: [
        ...localPlaylistItems,
        ...playlistItems,
        ...externalPlaylistItems,
        ...youtubePlaylistItems,
      ],
      [TAB_ALBUMS]: [...localAlbumItems, ...albumItems, ...youtubeAlbumItems],
      [TAB_ARTISTS]: [...localArtistItems, ...artistItems],
    };
    const source = sourcesByTab[activeTab];
    if (!source) return [];
    // A genre filter narrows the playlist tabs to playlists tagged with it on this PC.
    const genreScoped =
      genreFilter !== null &&
      (activeTab === TAB_ALL || activeTab === TAB_PLAYLISTS)
        ? source.filter(
            (item) =>
              item.kind === KIND_PLAYLIST &&
              playlistMatchesGenre(playlistGenres, item.id, genreFilter),
          )
        : source;
    const filtered =
      debouncedQuery.length === 0
        ? genreScoped
        : genreScoped.filter((item) => {
            const haystack = `${item.title} ${item.subtitle}`.toLowerCase();
            return haystack.includes(debouncedQuery);
          });

    return placePinnedFirst(
      newestFirst(filtered),
      pinnedIds,
      (item) => item.id,
    );
  }, [
    pinnedIds,
    activeTab,
    debouncedQuery,
    genreFilter,
    playlistGenres,
    localItems,
    localPlaylistItems,
    localAlbumItems,
    localArtistItems,
    playlistItems,
    externalPlaylistItems,
    youtubePlaylistItems,
    albumItems,
    youtubeAlbumItems,
    artistItems,
  ]);

  const playlistGenreActive =
    genreFilter !== null &&
    (activeTab === TAB_ALL || activeTab === TAB_PLAYLISTS);

  const visibleItems = useMem(
    () => filteredItems.slice(0, activeState.visibleCount),
    [activeState.visibleCount, filteredItems],
  );

  const hasMore = activeState.visibleCount < filteredItems.length;

  const setActiveTabState = useCb(
    (update: Partial<TabSlice>) => {
      setStateByTab((prev) => ({
        ...prev,
        [activeTab]: { ...prev[activeTab], ...update },
      }));
    },
    [activeTab],
  );

  const handleGenreFilterChange = useCb(
    (genre: string | null) => {
      setGenreFilter(genre);
      setActiveTabState({ visibleCount: PAGE_STEP, loadingMore: false });
    },
    [setActiveTabState],
  );

  const loadMore = useCb(() => {
    if (!hasMore || activeState.loadingMore) return;

    setActiveTabState({ loadingMore: true });
    if (timerBox.current) window.clearTimeout(timerBox.current);
    timerBox.current = window.setTimeout(() => {
      setStateByTab((prev) => ({
        ...prev,
        [activeTab]: {
          ...prev[activeTab],
          visibleCount: Math.min(
            prev[activeTab].visibleCount + PAGE_STEP,
            filteredItems.length,
          ),
          loadingMore: false,
        },
      }));
    }, MORE_DELAY_MS);
  }, [
    activeState.loadingMore,
    activeTab,
    filteredItems.length,
    hasMore,
    setActiveTabState,
  ]);

  const sentinelRef = useCb(
    (node: HTMLDivElement | null) => {
      observerBox.current?.disconnect();

      if (!node || !hasMore || activeState.loadingMore) return;

      observerBox.current = new IntersectionObserver(
        (entries) => {
          if (entries[0]?.isIntersecting) loadMore();
        },
        { rootMargin: SENTINEL_MARGIN },
      );
      observerBox.current.observe(node);
    },
    [activeState.loadingMore, hasMore, loadMore],
  );

  useEff(() => {
    const normalized = activeState.query.trim().toLowerCase();
    const timer = window.setTimeout(
      () => {
        setDebouncedQuery(normalized.length === 0 ? NO_QUERY : normalized);
      },
      normalized.length === 0 ? 0 : SEARCH_WAIT_MS,
    );

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeState.query]);

  useEff(() => {
    return () => {
      if (timerBox.current) window.clearTimeout(timerBox.current);
      observerBox.current?.disconnect();
    };
  }, []);

  const importJob = useImportJobStore((s) => s.job);
  const showsPlaylists = activeTab === TAB_PLAYLISTS || activeTab === TAB_ALL;
  const isImporting =
    Boolean(importJob) &&
    BUSY_IMPORT_STATUSES.includes(importJob?.status ?? NO_QUERY);

  // The archive label counts every shelf and collection kept in the library.
  const archiveTotal =
    (showCachedSongs ? 1 : 0) +
    2 +
    (isImporting ? 1 : 0) +
    playlistItems.length +
    externalPlaylistItems.length +
    youtubePlaylistItems.length +
    albumItems.length +
    youtubeAlbumItems.length +
    artistItems.length;
  const archiveLabel = initialLoading
    ? null
    : tr(
        archiveTotal === 1
          ? "library.archive_count_one"
          : "library.archive_count",
        { count: String(archiveTotal).padStart(2, "0") },
      );

  // Only without a search: a search with no matches keeps its own "no results" state.
  const genreEmptyState =
    playlistGenreActive && !hasSearchQuery && genreFilter ? (
      <GenreFilterEmptyState
        genre={genreFilter}
        onClear={() => setGenreFilter(null)}
      />
    ) : undefined;

  const prependNodes =
    showsPlaylists && !hasSearchQuery && !playlistGenreActive
      ? [
          <LikesPlaylistCard
            key={LIKES_KEY}
            count={likedCount}
            isLoading={likedCountLoading}
            viewMode={viewMode}
            onClick={() => navigate(LIKED_ROUTE)}
          />,
          ...(showCachedSongs
            ? [
                <VisibilityToggle
                  key={CACHED_KEY}
                  shown={sidebarShowsCached}
                  onChange={setSidebarShowsCached}
                >
                  <CachedSongsTile viewMode={viewMode} />
                </VisibilityToggle>,
              ]
            : []),
          <VisibilityToggle
            key={LOCAL_KEY}
            shown={sidebarShowsLocal}
            onChange={setSidebarShowsLocal}
          >
            <LocalFilesTile viewMode={viewMode} />
          </VisibilityToggle>,
          ...(isImporting && importJob
            ? [
                <ImportingCard
                  key={`importing-playlist-${importJob.id}`}
                  job={importJob}
                  viewMode={viewMode}
                />,
              ]
            : []),
        ]
      : undefined;

  return (
    <div ref={scrollBox} data-overlay-scrollbar className={PAGE_SHELL}>
      <div className={CONTENT_COLUMN}>
        {/* No visible title: the tabs open the page; screen readers still get its name. */}
        <h1 className={VISUALLY_HIDDEN}>{tr("library.title")}</h1>

        <div className={TOP_ROW}>
          <HistoryNavIsland />
          {archiveLabel ? (
            <span className={ARCHIVE_LABEL}>{archiveLabel}</span>
          ) : null}
        </div>

        <header className="relative z-20">
          <div className={TOOLBAR_ROW}>
            <TabBar activeTab={activeTab} onChange={setActiveTab} />
            <LibControls
              activeTab={activeTab}
              query={activeState.query}
              onQueryChange={(query) =>
                setActiveTabState({
                  query,
                  visibleCount: PAGE_STEP,
                  loadingMore: false,
                })
              }
              viewMode={viewMode}
              onViewModeChange={handleViewModeChange}
              onCreatePlaylist={
                showsPlaylists ? () => openCreatePlaylist() : undefined
              }
              genreFilter={genreFilter}
              onGenreFilterChange={handleGenreFilterChange}
            />
          </div>
        </header>

        <section aria-label={tr("library.title")}>
          {activeTab === TAB_PLAYLISTS && playlistsError ? (
            <div className={LOAD_ERROR_NOTE}>
              {tr("playlist.error_loading")}
            </div>
          ) : null}
          {initialLoading ? (
            <GridSkeleton viewMode={viewMode} />
          ) : (
            <Presence mode="wait" initial={false}>
              <M.div
                key={`${activeTab}:${debouncedQuery || "all"}:${genreFilter ?? "any"}:${viewMode}`}
                initial={GRID_ENTER}
                animate={GRID_REST}
                exit={GRID_EXIT}
                transition={GRID_TRANSITION}
              >
                <GridView
                  items={visibleItems}
                  loadingMore={activeState.loadingMore}
                  hasMore={hasMore}
                  hasSearchQuery={hasSearchQuery}
                  activeTab={activeTab}
                  viewMode={viewMode}
                  sentinelRef={sentinelRef}
                  emptyState={genreEmptyState}
                  prependNodes={prependNodes}
                />
              </M.div>
            </Presence>
          )}
        </section>
      </div>
    </div>
  );
}

export default function LibraryPage() {
  return <LibraryScreen />;
}
