import {
  memo as memoize,
  useCallback as useCb,
  useEffect as useEff,
  useLayoutEffect as useLayoutEff,
  useRef as useBox,
  useState as useS,
  useMemo as useMem,
  useSyncExternalStore as useSyncStore,
} from "react";
import {
  useLocation as useRouteLocation,
  useNavigate as useRouteNavigate,
} from "react-router-dom";
import {
  collectionPath as collectionRoute,
  collectionPreviewState as previewStateFor,
} from "@/features/collection/lib/collectionPreview";
import { openRelease as launchRelease } from "@/features/collection/lib/openRelease";
import {
  AnimatePresence as Presence,
  motion as M,
  useReducedMotion as usePrefersReducedMotion,
} from "framer-motion";
import {
  Search3Line as IconSearch,
  CloseCircleFill as IconClearCircle,
} from "@mingcute/react";
import RdTopBar from "@/widgets/topbar/ui/RdTopBar";
import MobileNavBar from "@/widgets/sidebar/ui/AirMobileNav";
import { HistoryNavIsland as RouteHistoryNav } from "@/widgets/header/ui/HistoryNavIsland";
import { cn as cx } from "@/shared/lib";
import { useLowQualityMode as useLowQuality } from "@/shared/lib/lowQuality";
import { requestOpenProfile as openUserProfile } from "@/shared/utils/openProfile";
import { formatTrackLength as formatLength } from "@/shared/utils/formatTime";
import { scrollFadeMask as buildScrollMask } from "@/shared/utils/scrollFadeMask";
import NotchControls from "./WindowControlsNotch";
import QueueDrawer from "./RightDrawer";
import { FullscreenRouteContext as FullRouteContext } from "../fullscreenRouteContext";
import BlurBackdrop from "./DynamicBlurBackground";
import { useGlobalShortcuts as useAppShortcuts } from "../hooks/useGlobalShortcuts";
import { useDisableButtonFocus as useNoButtonFocus } from "../hooks/useDisableButtonFocus";
import { useWindowPresence as useWinPresence } from "../hooks/useWindowPresence";
import { useWindowState as useWinState } from "../hooks/useWindowState";
import {
  SEARCH_FILTER_KEYS as FILTER_KEYS,
  isBackNavigablePath as canGoBack,
  isPointerPassThroughTarget as isPassThrough,
  mapAlbumSearchResult as toAlbumMatch,
  mapAllSearchItem as toAllMatch,
  mapArtistSearchResult as toArtistMatch,
  mapPlaylistSearchResult as toPlaylistMatch,
  mapProfileSearchResult as toProfileMatch,
  mapTrackSearchResult as toTrackMatch,
  measureSearchMorph as measureMorph,
  resolveIsDarkTheme as isDarkTheme,
  searchFilterIcon as filterIconFor,
  type SearchFilterKey as FilterKey,
  type SearchMotionMode as MotionMode,
} from "../utils/appFrameHelpers";
import {
  useSearchTracks as useTrackSearch,
  useSearchAll as useAllSearch,
  useSearchArtists as useArtistSearch,
  useSearchAlbums as useAlbumSearch,
  useSearchPlaylists as usePlaylistSearch,
  useSearchProfiles as useProfileSearch,
} from "@/features/search/hooks";
import { formatArtists as artistNames } from "@/shared/api";
import {
  FullscreenPlayer as FullscreenView,
  playerEngine as audioEngine,
  usePlayerStore as usePlayerData,
} from "@/features/player";
import PlayerBar from "@/features/player/ui/AirPlayerBar";
import ResultsList from "@/features/search/ui/SearchResultsList";
import {
  SearchHistoryList as HistoryList,
  useSearchHistoryStore as useHistoryStore,
} from "@/features/search";
import { useTranslation as useTr } from "@/languages";
import { useTheme as useColorTheme } from "next-themes";
import {
  AddToPlaylistModal as PlaylistAddModal,
  AddToLibraryModal as LibraryAddModal,
  RemoveFromPlaylistModal as PlaylistRemoveModal,
  RemoveFromLibraryModal as LibraryRemoveModal,
  ImportLikesModal as LikesImportModal,
  ImportReviewModal as ImportReviewDialog,
  LocalDropZone as LocalFileDrop,
  CreatePlaylistModal as PlaylistCreateModal,
  ExportPlaylistModal as PlaylistExportModal,
  useModalStore as useModals,
} from "@/features/library";
import {
  SettingsModal as SettingsDialog,
  useEffectiveCoverGlow as useCoverGlow,
  useMotionPrefsStore as useMotionPrefs,
} from "@/features/settings";
import {
  UpdateModal as UpdateDialog,
  UpdateToastBridge as UpdateToast,
} from "@/features/updater";
import { YoutubeSignInNotice as YoutubeNotice } from "@/features/youtube-auth";
import { HumanCheckNotice as HumanNotice } from "@/features/human-check";

interface AppFrameProps {
  children: React.ReactNode;
}

const QUEUE_WIDTH = 320;
const FRAME_GAP = 6;
const DRAWER_TWEEN = {
  duration: 0.28,
  ease: [0.22, 1, 0.36, 1],
} as const;
// the search popup spans the full width now that the side rail is gone, and
// starts right under the command bar (frame padding + bar height)
const TOP_BAR_H = 64;
const POPUP_X = FRAME_GAP;
const POPUP_Y = FRAME_GAP + TOP_BAR_H;
// critically damped (damping = 2 * sqrt(stiffness * mass)): an overshoot past the
// final size settles back by a few pixels at the end, which reads as shrinking
const POPUP_BOUNCE = {
  type: "spring",
  stiffness: 520,
  damping: 41,
  mass: 0.8,
} as const;
const BODY_HIDDEN = { opacity: 0, filter: "blur(6px)" } as const;
const BODY_SHOWN = {
  opacity: 1,
  filter: "blur(0px)",
  transition: { duration: 0.16, ease: "easeOut", delay: 0.07 },
} as const;
const BODY_OUT = {
  ...BODY_HIDDEN,
  transition: { duration: 0.08, ease: "easeIn" },
} as const;
// with the grow turned off in settings: the plain drop and fade search had before
const SLIDE_CURVE = [0.16, 1, 0.3, 1] as const;
const SLIDE_SHOWN = { opacity: 1, y: 0, scale: 1 } as const;
const BAR_SLIDE_OUT = { opacity: 0, y: -12, scale: 0.99 } as const;
const ISLAND_OUT = { opacity: 0, y: -6, scale: 0.99 } as const;
// when the bar is already open (switching history / results), the island's
// background starts as a sliver at the bar's bottom edge, across the 8px gap
const ISLAND_STRIP = { top: -8, height: 8, opacity: 0 } as const;
const QUERY_LINGER_MS = 60_000;
const BAR_FILLED_STYLE = {
  left: 0,
  top: 0,
  width: "100%",
  height: "100%",
  borderRadius: 8,
  opacity: 1,
} as const;
const GLYPH_SWAP = {
  initial: { opacity: 0, scale: 0.8 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.8 },
  transition: { duration: 0.1 },
};
const POPUP_FADE_IN = {
  ...POPUP_BOUNCE,
  opacity: { duration: 0.08 },
};
const ISLAND_FADE_OUT = {
  ...POPUP_BOUNCE,
  opacity: { duration: 0.1, delay: 0.12 },
};
const POPUP_STYLE = {
  top: POPUP_Y,
  right: FRAME_GAP,
  left: POPUP_X,
};

const ISLAND_SHELL =
  "relative w-[min(660px,calc(100vw-72px))] mt-[8px] pointer-events-auto flex flex-col";
const PANEL_SURFACE = "absolute bg-bg-panel border border-border-primary/50";
const ISLAND_BODY =
  "relative flex-1 min-h-0 flex flex-col overflow-hidden rounded-control";
const LEAD_ICON_BOX =
  "shrink-0 size-[19px] flex items-center justify-center text-text-tertiary";
const LOADER_RING =
  "inline-block h-[17px] w-[17px] rounded-full border-[1.5px] border-text-secondary border-t-transparent animate-spin";
const LEAD_ICON_IDLE = "inline-flex text-text-tertiary";
const FILTER_ROW =
  "flex gap-[6px] px-[14px] pt-[12px] pb-[6px] shrink-0 overflow-x-auto";
const FILTER_PILL =
  "absolute inset-0 rounded-item bg-border-alpha-14 pointer-events-none z-0";
const FILTER_LABEL = "relative z-[1] flex items-center gap-[7px]";

const SHELL_ROW =
  "flex-1 min-h-0 flex flex-row w-full gap-1.5 overflow-hidden relative z-10";
// the command bar sits on the page surface and joins the page below it
const MAIN_COL =
  "flex-1 flex flex-col min-w-0 h-full relative gap-0 overflow-hidden";
const TOP_BAR =
  "relative z-45 w-full shrink-0 select-none h-16 rounded-t-[14px] bg-rd-surface text-rd-on-surface";
const CONTENT_COL = "flex-1 min-h-0 flex flex-col relative";
const PAGE_COLUMN =
  "flex-1 min-w-0 flex flex-col relative h-full overflow-hidden bg-rd-surface text-rd-on-surface [--page-inset-top:8px]";
const PAGE_ROUNDED = "inset(0px 0px 0px 0px round 14px)";
// no top corners when the command bar sits directly above the page
const PAGE_JOINED = "inset(0px 0px 0px 0px round 0px 0px 14px 14px)";
const HISTORY_ROW =
  "flex items-center gap-2 px-6 pt-3 pb-2 select-none";
// redesigned pages draw their own history row at the top of their column
const OWN_HISTORY_ROUTES: ReadonlySet<string> = new Set([
  "/",
  "/library",
  "/collection",
]);
const PAGE_CORNER = "rounded-[14px]";
const PAGE_INSETS = "[--page-inset-bottom:0px] [--floating-inset-bottom:0px]";
const PAGE_FILL = "h-full w-full";
const SEARCH_SCRIM_ZONE = "absolute inset-0 pointer-events-auto z-[30]";
const QUEUE_SLOT = "pointer-events-auto absolute top-0 bottom-0 right-0 z-[50]";
const PLAYER_SLOT =
  "pointer-events-none absolute inset-x-0 bottom-0 z-[55]";
const FULLSCREEN_BASE =
  "dark absolute inset-0 z-[70] overflow-hidden rounded-[inherit] bg-black";
const DIM_LAYER =
  "absolute inset-0 z-[50] bg-black/20 pointer-events-none rounded-[inherit]";
const POPUP_WRAP =
  "absolute right-0 z-[60] flex flex-col items-center pointer-events-none pt-[54px]";
const POPUP_BAR_BOX =
  "relative w-[min(660px,calc(100vw-72px))] h-[54px] pointer-events-auto";
const POPUP_FIELD_ROW =
  "relative h-full flex items-center px-[18px] gap-[14px]";
const POPUP_INPUT =
  "w-full flex-1 bg-transparent border-none outline-none text-text-primary text-[16px] placeholder:text-text-tertiary font-[400] tracking-tight";
const CLEAR_TERM_BTN =
  "shrink-0 text-text-tertiary hover:text-text-primary transition-colors border-none bg-transparent p-0 flex items-center justify-center cursor-pointer";
const STACK_COL = "flex-1 min-h-0 flex flex-col";
const RESULTS_BODY = "relative flex-1 min-h-0 overflow-hidden";
const EMPTY_BOX =
  "flex h-full flex-col items-center justify-center gap-[6px] px-[20px] text-center";
const EMPTY_TITLE = "m-0 text-label text-text-primary font-medium";
const EMPTY_HINT = "m-0 text-caption text-text-tertiary";
const NOTCH_SLOT = "dark absolute top-1.5 right-1.5 z-[80]";

// the panel under the search bar: its background flies out of the sidebar search
// button together with the bar (or out of the bar, if it appears once search is
// already open) and back into the button on close; its content fades in on top
function SearchPanelIsland({
  motionMode,
  from,
  exitTo,
  className,
  children,
}: {
  motionMode: MotionMode;
  from: Record<string, number>;
  exitTo: Record<string, number>;
  className: string;
  children: React.ReactNode;
}) {
  const morphs = motionMode === "morph";
  const sliding = motionMode === "slide";
  const exitBackground = morphs
    ? { ...exitTo, transition: ISLAND_FADE_OUT }
    : undefined;
  return (
    <M.div
      initial={sliding ? ISLAND_OUT : false}
      animate={sliding ? SLIDE_SHOWN : undefined}
      exit={sliding ? ISLAND_OUT : undefined}
      transition={{ duration: 0.1, ease: SLIDE_CURVE }}
      className={cx(ISLAND_SHELL, className)}
    >
      <M.div
        aria-hidden="true"
        initial={morphs ? from : false}
        animate={BAR_FILLED_STYLE}
        exit={exitBackground}
        transition={POPUP_FADE_IN}
        className={PANEL_SURFACE}
      />
      <M.div
        initial={morphs ? BODY_HIDDEN : false}
        animate={BODY_SHOWN}
        exit={morphs ? BODY_OUT : undefined}
        className={ISLAND_BODY}
      >
        {children}
      </M.div>
    </M.div>
  );
}

const OverlayStack = memoize(function OverlayStack() {
  return (
    <>
      <LibraryRemoveModal />
      <LibraryAddModal />
      <PlaylistAddModal />
      <PlaylistRemoveModal />
      <LikesImportModal />
      <PlaylistCreateModal />
      <PlaylistExportModal />
      <ImportReviewDialog />
      <LocalFileDrop />
      <SettingsDialog />
      <UpdateDialog />
      <YoutubeNotice />
      {/* cloudflare's check when the edge challenges an api call after sign-in;
          the login page mounts its own */}
      <HumanNotice />
      <UpdateToast />
    </>
  );
});

function SearchLeadIcon({ loading }: { loading: boolean }) {
  return (
    // fixed to the icon's size so swapping to the smaller spinner doesn't shift the input
    <span className={LEAD_ICON_BOX}>
      <Presence mode="wait" initial={false}>
        {loading ? (
          <M.span
            key="loader"
            {...GLYPH_SWAP}
            className={LOADER_RING}
            aria-hidden="true"
          />
        ) : (
          <M.span key="icon" {...GLYPH_SWAP} className={LEAD_ICON_IDLE}>
            <IconSearch size={19} />
          </M.span>
        )}
      </Presence>
    </span>
  );
}

function FilterChipRow({
  activeFilter,
  labels,
  onSelect,
}: {
  activeFilter: FilterKey;
  labels: Record<FilterKey, string>;
  onSelect: (key: FilterKey) => void;
}) {
  return (
    <div className={FILTER_ROW}>
      {FILTER_KEYS.map((key) => {
        const isActive = activeFilter === key;
        const Glyph = filterIconFor(key);
        return (
          <button
            key={key}
            type="button"
            onClick={() => onSelect(key)}
            className={`
              relative flex items-center gap-[7px] px-[13px] py-[7px] rounded-item text-[13.5px] font-normal transition-colors border-none bg-transparent cursor-pointer select-none shrink-0
              ${
                isActive
                  ? "text-text-primary font-medium"
                  : "text-text-secondary hover:text-text-primary hover:bg-border-alpha-14"
              }
            `}
            style={{ lineHeight: "1.2" }}
          >
            {isActive && (
              <M.div
                layoutId="activeFilterPill"
                className={FILTER_PILL}
                transition={{ type: "spring", stiffness: 450, damping: 35 }}
              />
            )}
            <span className={FILTER_LABEL}>
              <Glyph size={15} />
              <span>{labels[key]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function AppFrame({ children }: AppFrameProps) {
  const location = useRouteLocation();
  const { pathname: pathName, search: queryString } = location;
  const navigate = useRouteNavigate();
  const { t: tr } = useTr();
  const { isEdgeToEdge: edgeToEdge } = useWinState();

  const searchOpen = useModals((s) => s.searchOpen);
  const openSearch = useModals((s) => s.openSearch);
  const closeSearch = useModals((s) => s.closeSearch);
  const openSettings = useModals((s) => s.openSettings);

  const [query, setQuery] = useS("");
  const [queueOpen, setQueueOpen] = useS(false);
  const [maskValue, setMaskValue] = useS(
    "linear-gradient(to bottom, black 0%, black 100%)",
  );
  const fullscreenOverlay = usePlayerData((s) => s.fullscreen);
  const setFullscreenOverlay = usePlayerData((s) => s.setFullscreen);
  const [fxReady, setFxReady] = useS(false);

  useEff(() => {
    if (pathName !== "/settings") return;
    openSettings();
    navigate("/", { replace: true });
  }, [pathName, openSettings, navigate]);

  const onQueueVisibilityChange = useCb((open: boolean) => {
    setQueueOpen(open);
  }, []);

  const onQueueToggleRequest = useCb(() => {
    setQueueOpen((prev) => !prev);
  }, []);

  const playerBarVisible = useSyncStore(
    audioEngine.subscribe,
    () => {
      const snapshot = audioEngine.getSnapshot();
      return snapshot.currentTrack !== null && snapshot.status !== "idle";
    },
    () => false,
  );

  const trackPresent = useSyncStore(
    audioEngine.subscribe,
    () => audioEngine.getSnapshot().currentTrack !== null,
    () => false,
  );

  const frameBox = useBox<HTMLDivElement>(null);
  const drawerBox = useBox<HTMLDivElement>(null);
  const searchPanelBox = useBox<HTMLDivElement>(null);
  const pageScrollBox = useBox<HTMLDivElement>(null);
  const prevRouteBox = useBox(pathName + queryString);
  const playerBarBox = useBox<HTMLDivElement>(null);
  const railBox = useBox<HTMLDivElement>(null);
  const listScrollBox = useBox<HTMLDivElement>(null);
  const inputBox = useBox<HTMLInputElement>(null);

  useEff(() => {
    const nextRoute = pathName + queryString;
    if (prevRouteBox.current === nextRoute) return;
    prevRouteBox.current = nextRoute;
    if (searchOpen && query.trim().length === 0) closeSearch();
  }, [pathName, queryString, searchOpen, query, closeSearch]);

  useLayoutEff(() => {
    const main = pageScrollBox.current;
    if (main && main.scrollTop !== 0) main.scrollTop = 0;
  }, [pathName, queryString]);

  const refreshMask = useCb(() => {
    const scroller = listScrollBox.current;
    if (!scroller) return;
    setMaskValue(buildScrollMask(scroller, 1, 7));
  }, []);

  useEff(() => {
    if (!searchOpen) {
      const resetTimer = setTimeout(() => {
        setQuery("");
      }, QUERY_LINGER_MS);
      return () => clearTimeout(resetTimer);
    }
    const maskFrame = requestAnimationFrame(refreshMask);
    requestAnimationFrame(() => {
      const input = inputBox.current;
      if (!input) return;
      input.select();
      input.focus();
    });
    return () => cancelAnimationFrame(maskFrame);
  }, [searchOpen, refreshMask]);

  const [activeFilter, setActiveFilter] = useS<FilterKey>("all");
  const filterNames: Record<FilterKey, string> = {
    all: tr("common.all"),
    playlists: tr("common.playlists"),
    albums: tr("common.albums"),
    artists: tr("common.artists"),
    tracks: tr("common.songs"),
  };

  const isAll = activeFilter === "all";
  const isTracks = activeFilter === "tracks";
  const isArtists = activeFilter === "artists";
  const isAlbums = activeFilter === "albums";
  const isPlaylists = activeFilter === "playlists";
  const isUsers = false; // Phase 1: people search needs the old backend; hidden
  const hasQuery = query.trim().length > 0;
  const onPlayerRoute = pathName === "/player";
  const drawsOwnHistory = OWN_HISTORY_ROUTES.has(pathName);
  const fullscreenOn = onPlayerRoute || fullscreenOverlay;
  const shellCacheBox = useBox<React.ReactNode>(null);
  if (!onPlayerRoute) {
    shellCacheBox.current = children;
  }
  const queueShown = queueOpen && !searchOpen && !fullscreenOn;

  const openFullscreen = useCb(() => {
    setFullscreenOverlay(true);
  }, [setFullscreenOverlay]);

  const dismissFullscreen = useCb(() => {
    setFullscreenOverlay(false);
  }, [setFullscreenOverlay]);

  const exitFullscreen = useCb(() => {
    if (fullscreenOverlay) {
      setFullscreenOverlay(false);
    } else if (onPlayerRoute) {
      navigate("/", { replace: true });
    }
  }, [fullscreenOverlay, onPlayerRoute, navigate, setFullscreenOverlay]);

  useEff(() => {
    if (fullscreenOn && !trackPresent) exitFullscreen();
  }, [fullscreenOn, trackPresent, exitFullscreen]);

  const openQueue = useCb(() => setQueueOpen(true), []);
  const closeQueue = useCb(() => setQueueOpen(false), []);

  const canStepBack = canGoBack(pathName);
  const onEscapeFallback = useCb(() => {
    if (queueOpen || searchOpen || fullscreenOn) return false;
    if (!canStepBack) return false;
    if (window.history.length > 1) navigate(-1);
    else navigate("/library");
    return true;
  }, [canStepBack, queueOpen, searchOpen, fullscreenOn, navigate]);

  useNoButtonFocus();
  useWinPresence();

  useAppShortcuts({
    searchOpen,
    openSearch,
    closeSearch,
    rightPanelOpen: queueOpen,
    openRightPanel: openQueue,
    closeRightPanel: closeQueue,
    fullscreenOpen: fullscreenOn,
    openFullscreen,
    closeFullscreen: exitFullscreen,
    onEscapeFallback,
  });

  // one object per mask, so the memoized lists skip the frame's other re-renders
  const maskStyle = useMem(
    () => ({ maskImage: maskValue, WebkitMaskImage: maskValue }),
    [maskValue],
  );

  const addHistory = useHistoryStore((s) => s.addItem);
  const historyItems = useHistoryStore((s) => s.items);
  const {
    items: allMatches,
    loading: allBusy,
    hasLoaded: allDone,
    runNow: runAllNow,
    partialWarning: searchWarning,
  } = useAllSearch(query, {
    enabled: searchOpen && isAll,
    limit: 20,
    debounceMs: 320,
  });

  const {
    tracks: trackMatches,
    loading: trackBusy,
    hasLoaded: trackDone,
    runNow: runTracksNow,
  } = useTrackSearch(query, {
    enabled: searchOpen && isTracks,
    limit: 20,
    debounceMs: 320,
  });

  const {
    artists: artistMatches,
    loading: artistBusy,
    hasLoaded: artistDone,
    runNow: runArtistsNow,
  } = useArtistSearch(query, {
    enabled: searchOpen && isArtists,
    limit: 20,
    debounceMs: 320,
  });

  const {
    albums: albumMatches,
    loading: albumBusy,
    hasLoaded: albumDone,
    runNow: runAlbumsNow,
  } = useAlbumSearch(query, {
    enabled: searchOpen && isAlbums,
    limit: 20,
    debounceMs: 320,
  });

  const {
    playlists: playlistMatches,
    loading: playlistBusy,
    hasLoaded: playlistDone,
    runNow: runPlaylistsNow,
  } = usePlaylistSearch(query, {
    enabled: searchOpen && isPlaylists,
    limit: 20,
    debounceMs: 320,
  });

  const {
    profiles: profileMatches,
    loading: profileBusy,
    hasLoaded: profileDone,
    runNow: runProfilesNow,
  } = useProfileSearch(query, {
    enabled: searchOpen && isUsers,
    limit: 20,
    debounceMs: 250,
  });

  const results = useMem(() => {
    if (isAll) return allMatches.map(toAllMatch);
    if (isTracks) return trackMatches.map(toTrackMatch);
    if (isArtists) return artistMatches.map(toArtistMatch);
    if (isAlbums) return albumMatches.map(toAlbumMatch);
    if (isPlaylists) return playlistMatches.map(toPlaylistMatch);
    if (isUsers) return profileMatches.map(toProfileMatch);
    return [];
  }, [
    isAll,
    isTracks,
    isArtists,
    isAlbums,
    isPlaylists,
    isUsers,
    allMatches,
    trackMatches,
    artistMatches,
    albumMatches,
    playlistMatches,
    profileMatches,
  ]);

  const busyByTab: Record<string, boolean> = {
    all: allBusy,
    tracks: trackBusy,
    artists: artistBusy,
    albums: albumBusy,
    playlists: playlistBusy,
  };
  const doneByTab: Record<string, boolean> = {
    all: allDone,
    tracks: trackDone,
    artists: artistDone,
    albums: albumDone,
    playlists: playlistDone,
  };
  const busy = busyByTab[activeFilter] ?? profileBusy;
  const ready = doneByTab[activeFilter] ?? profileDone;

  const emptyResults =
    query.trim().length >= 2 && !busy && ready && results.length === 0;

  const rerunSearch = () => {
    const runners: Record<string, (() => void) | undefined> = {
      all: runAllNow,
      tracks: runTracksNow,
      artists: runArtistsNow,
      albums: runAlbumsNow,
      playlists: runPlaylistsNow,
      users: runProfilesNow,
    };
    runners[activeFilter]?.();
  };
  useEff(() => {
    if (!fullscreenOn) return;
    setQueueOpen(false);
    closeSearch();
  }, [fullscreenOn, closeSearch]);

  useEff(() => {
    const onDocPointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (isPassThrough(target)) return;

      if (searchOpen) {
        const inPopup = searchPanelBox.current?.contains(target);
        const inSidebar = railBox.current?.contains(target);
        if (inPopup || inSidebar) return;
        closeSearch();
      }
      if (queueOpen) {
        const inQueue = drawerBox.current?.contains(target);
        const inPlayerBar = playerBarBox.current?.contains(target);
        const inSidebar = railBox.current?.contains(target);
        if (inQueue || inPlayerBar || inSidebar) return;
        const onChrome =
          event.clientY <= 32 ||
          (target instanceof Element &&
            target.closest("[data-window-drag]") !== null);
        if (!onChrome) onQueueVisibilityChange(false);
      }
    };

    document.addEventListener("mousedown", onDocPointerDown, true);
    return () => {
      document.removeEventListener("mousedown", onDocPointerDown, true);
    };
  }, [searchOpen, queueOpen, onQueueVisibilityChange, closeSearch]);

  // the search bar background grows out of the sidebar search button and
  // shrinks back into it; the button rect is measured when search opens (from
  // any entry point), relative to the bar, and kept for the exit
  const calmMotion = usePrefersReducedMotion() || useLowQuality();
  const morphEnabled = useMotionPrefs((s) => s.popupMorph);
  let motionMode: MotionMode = "slide";
  if (calmMotion) motionMode = "fade";
  else if (morphEnabled) motionMode = "morph";
  const morphs = motionMode === "morph";
  // a ref, not state: it is only read when the island mounts, and setting state
  // re-rendered the whole frame right in the middle of the island animation
  const barGrownRef = useBox(false);
  const morphOriginRef = useBox({ left: 0, top: 0, width: 0, height: 0 });
  const wasOpenRef = useBox(false);
  if (searchOpen && !wasOpenRef.current) {
    const measured = measureMorph(
      frameBox.current,
      railBox.current,
      POPUP_X,
      POPUP_Y,
      FRAME_GAP,
    );
    if (measured) morphOriginRef.current = measured;
  }
  wasOpenRef.current = searchOpen;
  // the results island waits for the bar to finish growing only on open
  if (!searchOpen) barGrownRef.current = false;
  const morphOrigin = morphOriginRef.current;
  // the island sits under the bar: 54px bar + 8px gap
  const collapsedOrigin = {
    ...morphOrigin,
    top: morphOrigin.top - 62,
    borderRadius: 9,
    opacity: 0,
  };

  const playSearchTrack = useCb(
    (track: any) => {
      audioEngine.primeUserGesture();
      if (!track) return;
      const durationMs = track.durationMs ?? track.duration_ms;
      const durationText = durationMs ? formatLength(durationMs) : "";
      addHistory({
        id: track.id,
        type: "track",
        title: track.title,
        subtitle: artistNames(track.artists as never),
        coverUrl: track.coverUrl,
        explicit: track.explicit,
        duration: durationText,
        durationMs,
        itemData: track,
      });
      void audioEngine.playTrack(
        track,
        [track],
        `${track.title} Radio`,
        track.coverUrl,
      );
    },
    [addHistory],
  );

  const visitSearchItem = useCb(
    (entry: any) => {
      closeSearch();
      const profileEntry =
        entry._type === "profile" || entry.type === "profile";
      const artistEntry =
        entry._type === "artist" ||
        entry.followers !== undefined ||
        activeFilter === "artists";
      const playlistEntry =
        entry._type === "playlist" ||
        entry.owner !== undefined ||
        activeFilter === "playlists";
      const albumEntry =
        entry._type === "album" ||
        entry.totalTracks !== undefined ||
        entry.total_tracks !== undefined ||
        activeFilter === "albums";

      if (profileEntry) {
        const ref = entry.username || entry.id;
        if (!ref) return;
        addHistory({
          id: entry.id,
          type: "profile",
          title:
            entry.title ||
            entry.displayName ||
            (entry.username ? `@${entry.username}` : ""),
          subtitle: entry.username ? `@${entry.username}` : tr("common.users"),
          coverUrl: entry.coverUrl,
          itemData: entry,
        });
        openUserProfile(ref);
        return;
      }

      if (artistEntry) {
        addHistory({
          id: entry.id,
          type: "artist",
          title: entry.name || entry.title,
          subtitle: tr("common.artists"),
          coverUrl: entry.coverUrl,
          itemData: entry,
        });
        navigate(`/artist?id=${encodeURIComponent(entry.id)}`);
        return;
      }

      if (playlistEntry) {
        const title = entry.name || entry.title;
        const subtitle = entry.author || entry.owner || tr("common.playlists");
        addHistory({
          id: entry.id,
          type: "playlist",
          title,
          subtitle,
          coverUrl: entry.coverUrl,
          itemData: entry,
        });
        if (entry.isAirPlaylist) {
          navigate(`/library/playlist?id=${encodeURIComponent(entry.id)}`);
          return;
        }
        navigate(collectionRoute("playlist", entry.id), {
          state: previewStateFor({
            title,
            coverUrl: entry.coverUrl,
            subtitle: entry.author || entry.owner,
          }),
        });
        return;
      }

      if (albumEntry) {
        const title = entry.name || entry.title;
        const artistsLine =
          artistNames(entry.artists as never) ||
          artistNames(entry.artist as never);
        addHistory({
          id: entry.id,
          type: "album",
          title,
          subtitle: artistsLine || tr("common.albums"),
          coverUrl: entry.coverUrl,
          itemData: entry,
        });
        const albumTracks = Number(entry.totalTracks ?? entry.total_tracks);
        const isSingle =
          entry.albumType === "single" || entry.album_type === "single";
        void launchRelease(
          entry.id,
          () =>
            navigate(collectionRoute("album", entry.id), {
              state: previewStateFor({
                title,
                coverUrl: entry.coverUrl,
                subtitle: artistsLine,
              }),
            }),
          {
            trackCount: albumTracks > 0 ? albumTracks : undefined,
            releaseType: isSingle ? "single" : undefined,
          },
        );
      }
    },
    [activeFilter, closeSearch, navigate, addHistory, tr],
  );

  const saveQuery = useCb(
    (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (!trimmed) return;
      addHistory({
        id: `term:${trimmed.toLowerCase()}`,
        type: "query",
        title: trimmed,
      });
    },
    [addHistory],
  );

  const pickHistoryQuery = useCb(
    (queryText: string) => {
      setQuery(queryText);
      saveQuery(queryText);
      inputBox.current?.focus();
    },
    [saveQuery],
  );

  const { resolvedTheme: themeName } = useColorTheme();
  const isDark = isDarkTheme(themeName);
  const glowOn = useCoverGlow();

  const popupMorphs = morphs;
  const popupSlides = motionMode === "slide";
  const popupFrom = popupMorphs
    ? false
    : popupSlides
      ? BAR_SLIDE_OUT
      : { opacity: 0 };
  const popupTo = popupMorphs
    ? undefined
    : popupSlides
      ? SLIDE_SHOWN
      : { opacity: 1 };
  const popupOut = popupMorphs
    ? undefined
    : popupSlides
      ? BAR_SLIDE_OUT
      : { opacity: 0 };
  const barFrom = popupMorphs
    ? { ...morphOrigin, borderRadius: 9, opacity: 0 }
    : false;
  const barOut = popupMorphs
    ? {
        ...morphOrigin,
        borderRadius: 9,
        opacity: 0,
        transition: ISLAND_FADE_OUT,
      }
    : undefined;
  const islandFrom = barGrownRef.current ? ISLAND_STRIP : collapsedOrigin;
  return (
    <div
      ref={frameBox}
      onScroll={(event) => {
        if (event.currentTarget.scrollLeft !== 0) {
          event.currentTarget.scrollLeft = 0;
        }
        if (event.currentTarget.scrollTop !== 0) {
          event.currentTarget.scrollTop = 0;
        }
      }}
      style={edgeToEdge ? undefined : { clipPath: "inset(0 round 12px)" }}
      className={`app-shell-enter relative flex flex-col h-full w-full overflow-hidden p-1.5 gap-1.5 ${
        fullscreenOn ? "bg-black" : "bg-rd-surface-low"
      } ${edgeToEdge ? "rounded-none" : "rounded-item"}`}
    >
      <div
        className={cx(SHELL_ROW, fullscreenOverlay && fxReady && "invisible")}
      >
        <div className={MAIN_COL}>
          {!fullscreenOn && (
            <header ref={railBox} data-window-drag className={TOP_BAR}>
              <RdTopBar />
            </header>
          )}

          <div className={CONTENT_COL}>
            {/* the queue doesn't squeeze the page: the page keeps its width and is only
              clipped on the right, the queue sits in the uncovered gap of the canvas */}
            <M.main
              initial={false}
              animate={{
                clipPath: queueShown
                  ? `inset(0px ${QUEUE_WIDTH + FRAME_GAP}px 0px 0px round 14px)`
                  : fullscreenOn
                    ? PAGE_ROUNDED
                    : PAGE_JOINED,
              }}
              transition={DRAWER_TWEEN}
              className={cx(PAGE_COLUMN, PAGE_CORNER, PAGE_INSETS)}
            >
              {glowOn ? <BlurBackdrop isDark={isDark} /> : null}
              <div
                ref={pageScrollBox}
                className={`relative z-10 h-full ${
                  searchOpen || fullscreenOn
                    ? "overflow-hidden"
                    : "overflow-y-auto"
                }`}
              >
                <div
                  className={cx(
                    PAGE_FILL,
                    playerBarVisible &&
                      !fullscreenOn &&
                      !drawsOwnHistory &&
                      "pb-[112px]",
                  )}
                >
                  {!onPlayerRoute && !drawsOwnHistory ? (
                    <div className={HISTORY_ROW}>
                      <RouteHistoryNav className="gap-2" />
                    </div>
                  ) : null}
                  {onPlayerRoute ? shellCacheBox.current : children}
                </div>
              </div>

              {searchOpen && (
                <div
                  className={SEARCH_SCRIM_ZONE}
                  onClick={() => closeSearch()}
                />
              )}
            </M.main>

            {!fullscreenOn && (
              <Presence initial={false}>
                {queueShown && (
                  <M.aside
                    key="right-drawer"
                    ref={drawerBox}
                    initial={{ x: QUEUE_WIDTH + FRAME_GAP }}
                    animate={{ x: 0 }}
                    exit={{ x: QUEUE_WIDTH + FRAME_GAP }}
                    transition={DRAWER_TWEEN}
                    className={QUEUE_SLOT}
                    style={{ width: QUEUE_WIDTH }}
                  >
                    <QueueDrawer onClose={closeQueue} />
                  </M.aside>
                )}
              </Presence>
            )}
          </div>

          {playerBarVisible && (
            <div ref={playerBarBox} className={PLAYER_SLOT}>
              <PlayerBar
                onQueueToggle={onQueueToggleRequest}
                queueOpen={queueOpen}
                onFullscreenOpen={openFullscreen}
              />
            </div>
          )}

          <MobileNavBar
            onQueueToggle={onQueueToggleRequest}
            queueOpen={queueOpen}
          />
        </div>
      </div>

      <Presence initial={false}>
        {fullscreenOverlay ? (
          <M.div
            key="fullscreen-player-overlay"
            data-theme="dark"
            data-air-fullscreen-overlay
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={() => setFxReady(fullscreenOverlay)}
            className={`dark absolute inset-0 z-[70] overflow-hidden rounded-[inherit] bg-black ${
              fxReady ? "" : "will-change-transform"
            }`}
          >
            <FullscreenView
              onClose={dismissFullscreen}
              effectsReady={fxReady}
            />
          </M.div>
        ) : onPlayerRoute ? (
          <div data-theme="dark" className={FULLSCREEN_BASE}>
            <FullRouteContext.Provider value>
              {children}
            </FullRouteContext.Provider>
          </div>
        ) : null}
      </Presence>

      {/* dims the whole window, header and player included; clicks pass through so
          window controls and dragging keep working, the page is guarded above */}
      <Presence>
        {searchOpen && (
          <M.div
            key="search-dim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={DIM_LAYER}
          />
        )}
      </Presence>

      <Presence>
        {searchOpen && (
          <M.div
            key="search-popup-wrapper"
            ref={searchPanelBox}
            initial={popupFrom}
            animate={popupTo}
            exit={popupOut}
            transition={{ duration: 0.18, ease: SLIDE_CURVE }}
            className={POPUP_WRAP}
            style={POPUP_STYLE}
          >
            <div className={POPUP_BAR_BOX}>
              <M.div
                aria-hidden="true"
                initial={barFrom}
                animate={BAR_FILLED_STYLE}
                exit={barOut}
                transition={POPUP_FADE_IN}
                onAnimationComplete={() => {
                  if (searchOpen) barGrownRef.current = true;
                }}
                className={PANEL_SURFACE}
              />
              <M.div
                initial={morphs ? BODY_HIDDEN : false}
                animate={BODY_SHOWN}
                exit={morphs ? BODY_OUT : undefined}
                className={POPUP_FIELD_ROW}
              >
                <SearchLeadIcon loading={busy} />

                <input
                  ref={inputBox}
                  placeholder={tr("common.search")}
                  style={{
                    lineHeight: "1.2",
                  }}
                  className={POPUP_INPUT}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    saveQuery(query);
                    rerunSearch();
                  }}
                  onChange={(event) => setQuery(event.target.value)}
                  value={query}
                  autoFocus
                  type="text"
                />

                <Presence>
                  {query.length > 0 && (
                    <M.button
                      key="clear-btn"
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.85 }}
                      transition={{ duration: 0.12 }}
                      onClick={() => {
                        setQuery("");
                        inputBox.current?.focus();
                      }}
                      aria-label={tr("settings.shortcuts.clear_search")}
                      type="button"
                      className={CLEAR_TERM_BTN}
                    >
                      <IconClearCircle size={18} />
                    </M.button>
                  )}
                </Presence>
              </M.div>
            </div>

            {/* propagate: without it closing search drops the island instantly instead
                of running its exit back into the sidebar button */}
            <Presence propagate>
              {(hasQuery || historyItems.length > 0) && (
                <SearchPanelIsland
                  key="search-island"
                  motionMode={motionMode}
                  from={islandFrom}
                  exitTo={collapsedOrigin}
                  className={
                    hasQuery
                      ? "max-h-[500px] h-[500px]"
                      : "max-h-[480px] h-auto"
                  }
                >
                  <Presence mode="wait" initial={false}>
                    {hasQuery ? (
                      <M.div
                        key="search-results"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.08 }}
                        className={STACK_COL}
                      >
                        <FilterChipRow
                          activeFilter={activeFilter}
                          labels={filterNames}
                          onSelect={setActiveFilter}
                        />

                        <div className={RESULTS_BODY}>
                          <Presence mode="wait">
                            {emptyResults ? (
                              <M.div
                                key="search-empty"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.08 }}
                                className={EMPTY_BOX}
                              >
                                <p className={EMPTY_TITLE}>
                                  {tr("common.no_results")}
                                </p>
                                <p className={EMPTY_HINT}>
                                  {tr("common.try_another_search")}
                                </p>
                              </M.div>
                            ) : results.length > 0 ? (
                              <M.div
                                key={`search-matches-${activeFilter}`}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.08 }}
                                className={PAGE_FILL}
                              >
                                <ResultsList
                                  items={results}
                                  isArtistSearchFilter={isArtists}
                                  isPlaylistSearchFilter={isPlaylists}
                                  isUserSearchFilter={isUsers}
                                  onPlayFromSearch={playSearchTrack}
                                  onNavigateItem={visitSearchItem}
                                  onScroll={refreshMask}
                                  scrollRef={listScrollBox}
                                  maskStyle={maskStyle}
                                  partialWarning={searchWarning}
                                />
                              </M.div>
                            ) : null}
                          </Presence>
                        </div>
                      </M.div>
                    ) : (
                      <M.div
                        key="search-history"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.08 }}
                        className={STACK_COL}
                      >
                        <HistoryList
                          onSelectQuery={pickHistoryQuery}
                          onPlayTrack={playSearchTrack}
                          onNavigateItem={visitSearchItem}
                          onScroll={refreshMask}
                          scrollRef={listScrollBox}
                          maskStyle={maskStyle}
                        />
                      </M.div>
                    )}
                  </Presence>
                </SearchPanelIsland>
              )}
            </Presence>
          </M.div>
        )}
      </Presence>

      <OverlayStack />
      {fullscreenOn && (
        <div data-theme="dark" className={NOTCH_SLOT}>
          <NotchControls tone="glass" blur />
        </div>
      )}
    </div>
  );
}
