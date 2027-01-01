import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  motion as frameMotion,
  AnimatePresence as PresenceGroup,
} from "framer-motion";
import lottiePlayer from "lottie-web/build/player/lottie_light";
import type * as LottieTypes from "lottie-web/build/player/lottie_light";
import { CheckCircle as CircleCheck } from "@solar-icons/react";
import { FolderOpenLine as OpenFolderIcon } from "@mingcute/react";
import PrimaryButton from "@/shared/ui/Button";
import {
  ToggleSwitch,
  useToast,
  type ToastCallable,
  type ToastVariant,
} from "@/shared/ui";
import { useLowQualityMode } from "@/shared/lib/lowQuality";
import { useCachedTracksStore as useCachedLibraryStore } from "@/features/library/cached";
import { PresetPills as PresetChoices } from "@/shared/ui/PresetPills";
import { useTranslation as useI18n } from "@/languages";
import duckAnimation from "@/assets/animations/clean_duck.json";
import * as cacheApi from "@/shared/utils/cacheManager";
import { useSavedTracksStore as useSavedLibraryStore } from "@/features/library/saved";
import {
  SettingRow as SettingsRowItem,
  SettingSection as SettingsGroup,
} from "../controls";
import {
  SMOOTH_EASE,
  StorageOverview,
  useSongEstimate,
} from "./StorageOverview";
import { StorageSizeAction as SizeActionControl } from "./StorageSizeAction";
import { StorageFolderButton as FolderActionButton } from "./StorageFolderButton";
import { StorageLocationPill as LocationPillButton } from "./StorageLocationPill";
import {
  StorageDownloadsSection as DownloadsPanelSection,
  type StorageRemoveKind,
} from "./StorageDownloadsSection";

type Translate = (
  key: string,
  params?: Record<string, string | number>,
) => string;

type ClearKind = "cache" | StorageRemoveKind;

interface Notice {
  message: string;
  tone: ToastVariant;
}

interface PendingMove {
  plan: cacheApi.LocationPlan;
  reset: boolean;
}

const GIGABYTE = 1024 * 1024 * 1024;
const LIMIT_CHOICES = [GIGABYTE, 3 * GIGABYTE, 10 * GIGABYTE, 0];
const SONG_SIZE = {
  fallback: 4 * 1024 * 1024,
  min: 2 * 1024 * 1024,
  max: 12 * 1024 * 1024,
};
const TIMING = {
  settle: 900,
  finish: 260,
  done: 140,
  analyticsDebounce: 600,
};
const DUCK_SIZE = { default: 130, clearing: 140 };
const ICON_SIZE = { large: 30, check: 36 };

const LAYOUT = {
  root: "flex-1 flex flex-col relative w-full h-full min-h-[460px]",
  mainView: "flex flex-col gap-[18px] pt-[8px] pb-[4px] w-full",
  center:
    "flex-1 flex flex-col items-center justify-center my-auto py-6 text-center px-4 w-full h-full",
};

const STATE_STYLES = {
  duck: "select-none pointer-events-none flex items-center justify-center overflow-hidden my-1",
  icon: "w-[64px] h-[64px] rounded-full bg-border-alpha-14 flex items-center justify-center text-text-primary mb-2",
  heading: "text-text-primary text-heading font-[600] m-0 mt-2",
  body: "text-text-tertiary text-body max-w-[340px] m-0 mt-1 leading-normal",
  confirmBody:
    "text-text-tertiary text-body max-w-[360px] m-0 mt-1 leading-normal break-words",
  confirmNote:
    "text-text-tertiary text-caption max-w-[360px] m-0 mt-2 leading-normal",
  actions: "flex flex-row items-center justify-center gap-2 mt-6",
  actionButton: "min-w-[120px] whitespace-nowrap",
  clearingTitle: "text-text-primary text-[17px] font-[600] m-0 mt-3",
  clearingBody:
    "text-text-tertiary text-body max-w-[320px] m-0 mt-1 leading-normal",
  doneButton: "mt-6 min-w-[120px]",
  progressTrack:
    "w-[200px] h-[4px] bg-border-alpha-14 rounded-full overflow-hidden mt-5",
  movingTrack:
    "relative w-[200px] h-[4px] bg-border-alpha-14 rounded-full overflow-hidden mt-5",
  movingThumb: "absolute inset-y-0 w-[40%] rounded-full bg-text-primary",
  progressFill:
    "h-full bg-text-primary transition-all duration-200 ease-out rounded-full",
  locationControls: "flex items-center gap-2",
};

const MOVE_RESET_TITLE_KEY = "settings.storage.move_reset_title";
const MOVE_TITLE_KEY = "settings.storage.move_title";
const MOVE_DESC_KEY = "settings.storage.move_desc";
const MOVE_DESC_EMPTY_KEY = "settings.storage.move_desc_empty";

const PRESENCE_MODE = "popLayout";

const FADE_HIDDEN_SCALE = 0.985;
const FADE_DURATION = 0.32;
const FADE_SHOWN = { opacity: 1, scale: 1 };
const FADE = {
  initial: { opacity: 0, scale: FADE_HIDDEN_SCALE },
  animate: FADE_SHOWN,
  exit: { opacity: 0, scale: FADE_HIDDEN_SCALE },
  transition: { duration: FADE_DURATION, ease: SMOOTH_EASE },
};

const edgeOffset = (left: string) => ({ left });
const MOVING_SLIDE = { duration: 1.3, ease: SMOOTH_EASE, repeat: Infinity };
const MOVING_BAR = {
  moving: {
    initial: edgeOffset("-40%"),
    animate: edgeOffset("100%"),
    transition: MOVING_SLIDE,
  },
  still: {
    initial: edgeOffset("30%"),
    animate: edgeOffset("30%"),
    transition: { duration: 0 },
  },
};

interface ClearCopy {
  working: string;
  workingDesc: string;
  done: string;
  doneDesc: string;
  error: string;
}

function removalCopy(
  working: string,
  workingDesc: string,
  doneDesc: string,
): ClearCopy {
  return {
    working,
    workingDesc,
    done: "settings.storage.removed_title" as const,
    doneDesc,
    error: "settings.storage.remove_failed",
  };
}

const CLEAR_COPY: Record<ClearKind, ClearCopy> = {
  cache: {
    working: "settings.storage.clearing_title" as const,
    workingDesc: "settings.storage.clearing_subtitle" as const,
    done: "settings.storage.cleared_title" as const,
    doneDesc: "settings.storage.cleared_subtitle" as const,
    error: "settings.cache.local_cache.error",
  },
  liked: removalCopy(
    "settings.storage.removing_liked_title",
    "settings.storage.removing_subtitle",
    "settings.storage.removed_liked_subtitle",
  ),
  local: removalCopy(
    "settings.storage.removing_local_title",
    "settings.storage.removing_subtitle",
    "settings.storage.removed_local_subtitle",
  ),
  shared: removalCopy(
    "settings.storage.removing_shared_title",
    "settings.storage.removing_subtitle",
    "settings.storage.removed_shared_subtitle",
  ),
};

const PLAN_ISSUE_KEYS: Record<string, string> = {};
PLAN_ISSUE_KEYS.same = "settings.storage.location_same";
PLAN_ISSUE_KEYS.nested = "settings.storage.location_nested";

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function findScrollParent(node: HTMLElement | null): HTMLElement | null {
  for (
    let scrollNode = node?.parentElement ?? null;
    scrollNode;
    scrollNode = scrollNode.parentElement
  ) {
    const { overflowY: overflowMode } = getComputedStyle(scrollNode);
    const scrollable = overflowMode === "auto" || overflowMode === "scroll";
    if (scrollable && scrollNode.scrollHeight > scrollNode.clientHeight) {
      return scrollNode;
    }
  }
  return null;
}

function compactPath(dir: string): string {
  const segments = dir.split(/[\\/]+/).filter(Boolean);
  if (segments.length <= 2) return dir;
  const joiner = dir.includes("\\") ? "\\" : "/";
  return `…${joiner}${segments.slice(-2).join(joiner)}`;
}

function totalBytes(categories: cacheApi.StorageCategoryItem[]): number {
  return categories.reduce((sum, entry) => sum + entry.bytes, 0);
}

function pickCategory(
  categories: cacheApi.StorageCategoryItem[],
  id: cacheApi.StorageCategoryId,
): cacheApi.StorageCategoryItem | undefined {
  return categories.find((entry) => entry.id === id);
}

interface SplitBuckets {
  cache: cacheApi.StorageCategoryItem[];
  music: cacheApi.StorageCategoryItem[];
}

function partitionCategories(analytics: cacheApi.StorageAnalytics | null): {
  cacheCategories: cacheApi.StorageCategoryItem[];
  musicCategories: cacheApi.StorageCategoryItem[];
} {
  const buckets: SplitBuckets = { cache: [], music: [] };
  for (const category of analytics?.categories ?? []) {
    if (cacheApi.LIBRARY_CATEGORY_IDS.has(category.id))
      buckets.music.push(category);
    else buckets.cache.push(category);
  }
  return { cacheCategories: buckets.cache, musicCategories: buckets.music };
}

/** average size of one music item, clamped to a sane range when samples look odd */
function averageSongBytes(
  musicCategories: cacheApi.StorageCategoryItem[],
): number {
  const candidate = musicCategories.find(
    (entry) => entry.bytes > 0 && (entry.count ?? 0) > 0,
  );
  if (!candidate) return SONG_SIZE.fallback;
  const mean = candidate.bytes / (candidate.count ?? 1);
  return Math.min(SONG_SIZE.max, Math.max(SONG_SIZE.min, mean));
}

function limitOptions(tr: Translate) {
  return LIMIT_CHOICES.map((bytes) => ({
    value: bytes,
    label:
      bytes === 0 ? tr("settings.storage.no_limit") : `${bytes / GIGABYTE} GB`,
  }));
}

function describeLocation(
  location: cacheApi.StorageLocation | null,
  tr: Translate,
): string {
  if (location?.unavailable) return tr("settings.storage.location_unavailable");
  if (location?.custom) return location.dir;
  return tr("settings.storage.location_desc");
}

/** toasts queued after the shell reports where the music folder lives */
function collectLocationNotices(
  location: cacheApi.StorageLocation,
  tr: Translate,
): Notice[] {
  const notices: Notice[] = [];
  if (location.unavailable) {
    notices.push({
      message: tr("settings.storage.location_unavailable"),
      tone: "info",
    });
  }
  const result = location.result;
  if (!result) return notices;
  if (!result.ok) {
    notices.push({
      message: tr("settings.storage.location_move_failed"),
      tone: "error",
    });
  } else if (result.to) {
    notices.push({
      message: tr("settings.storage.location_moved", { path: result.to }),
      tone: "success",
    });
  } else {
    notices.push({
      message: tr("settings.storage.location_moved_default"),
      tone: "success",
    });
  }
  return notices;
}

function explainMoveIssue(
  locationPlan: Pick<cacheApi.LocationPlan, "status"> &
    Partial<cacheApi.LocationPlan>,
  tr: Translate,
  notify: ToastCallable,
) {
  if (locationPlan.status === "cancelled" || locationPlan.status === "ok") {
    return;
  }
  if (locationPlan.status === "no-space") {
    notify(
      tr("settings.storage.location_no_space", {
        need: cacheApi.formatStorageBytes(locationPlan.bytes ?? 0),
        free: cacheApi.formatStorageBytes(locationPlan.freeBytes ?? 0),
      }),
      "error",
    );
    return;
  }
  const key =
    PLAN_ISSUE_KEYS[locationPlan.status] ??
    "settings.storage.location_unwritable";
  notify(tr(key), locationPlan.status === "same" ? "info" : "error");
}

function CleaningDuck({ diameter = DUCK_SIZE.default }: { diameter?: number }) {
  const lowQuality = useLowQualityMode();
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<LottieTypes.AnimationItem | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (lowQuality || !host) return;

    const animation = lottiePlayer.loadAnimation({
      container: host,
      renderer: "svg",
      loop: true,
      autoplay: true,
      animationData: duckAnimation,
    });
    playerRef.current = animation;

    return () => {
      animation.destroy();
      playerRef.current = null;
    };
  }, [lowQuality]);

  return (
    <div
      ref={hostRef}
      style={{ width: diameter, height: diameter }}
      className={STATE_STYLES.duck}
    />
  );
}

/** keeps the analytics cache warm while the tab is open and re-reads it after library edits */
function useAnalyticsFeed(options: {
  savedCount: number;
  sharedCount: number;
  t: Translate;
  toast: ToastCallable;
}) {
  const { savedCount, sharedCount, t, toast: notifyToast } = options;
  const [analytics, setAnalytics] = useState<cacheApi.StorageAnalytics | null>(
    cacheApi.getCachedStorageAnalytics,
  );

  const refresh = async () => {
    setAnalytics(await cacheApi.refreshStorageAnalytics(true));
  };

  useEffect(() => cacheApi.subscribeStorageAnalytics(setAnalytics), []);

  useEffect(() => {
    const cached = cacheApi.getCachedStorageAnalytics();
    if (!cached) return;
    let alive = true;
    cacheApi
      .refreshStorageAnalytics()
      .then((data) => {
        if (alive) setAnalytics(data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const handle = setTimeout(() => {
      cacheApi
        .refreshStorageAnalytics()
        .then(setAnalytics)
        .catch(() => {
          notifyToast(t("settings.cache.local_cache.error"), "error");
        });
    }, TIMING.analyticsDebounce);
    return () => clearTimeout(handle);
  }, [savedCount, sharedCount, t, notifyToast]);

  return { analytics, refresh };
}

/** reads the music folder once per tab mount and remembers any move that just finished */
function useFolderLocation(tr: Translate, notify: ToastCallable) {
  const [location, setLocation] = useState<cacheApi.StorageLocation | null>(
    null,
  );
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const [isPickingLocation, setIsPickingLocation] = useState(false);
  const [isRelocating, setIsRelocating] = useState(false);
  const fetchedRef = useRef(false);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    void cacheApi.getStorageLocation().then((nextLocation) => {
      setLocation(nextLocation);
      for (const notice of collectLocationNotices(nextLocation, tr)) {
        notify(notice.message, notice.tone);
      }
    });
  }, [tr, notify]);

  return {
    location,
    pendingMove,
    setPendingMove,
    picking: isPickingLocation,
    setPicking: setIsPickingLocation,
    moving: isRelocating,
    setMoving: setIsRelocating,
  };
}

/** shared shell for the animated panels that replace the main view */
function StatusPanel({ children }: { children: ReactNode }) {
  return (
    <frameMotion.div {...FADE} className={LAYOUT.center}>
      {children}
    </frameMotion.div>
  );
}

function IconBadge({ children }: { children: ReactNode }) {
  return <div className={STATE_STYLES.icon}>{children}</div>;
}

function MovingState({
  lowQuality,
  tr,
}: {
  lowQuality: boolean;
  tr: Translate;
}) {
  const thumbMotion = lowQuality ? MOVING_BAR.still : MOVING_BAR.moving;
  return (
    <StatusPanel>
      <IconBadge>
        <OpenFolderIcon size={ICON_SIZE.large} />
      </IconBadge>
      <h3 className={STATE_STYLES.heading}>
        {tr("settings.storage.moving_title")}
      </h3>
      <p className={STATE_STYLES.body}>{tr("settings.storage.moving_desc")}</p>
      <div className={STATE_STYLES.movingTrack}>
        <frameMotion.div
          className={STATE_STYLES.movingThumb}
          {...thumbMotion}
        />
      </div>
    </StatusPanel>
  );
}

function ConfirmMoveState({
  pendingMove,
  tr,
  onCancel,
  onConfirm,
}: {
  pendingMove: PendingMove;
  tr: Translate;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { plan, reset } = pendingMove;
  const headingKey = reset ? MOVE_RESET_TITLE_KEY : MOVE_TITLE_KEY;
  const descriptionText = tr(
    plan.bytes > 0 ? MOVE_DESC_KEY : MOVE_DESC_EMPTY_KEY,
    {
      size: cacheApi.formatStorageBytes(plan.bytes),
      path: plan.target ?? tr("settings.storage.location_default"),
    },
  );
  return (
    <StatusPanel>
      <IconBadge>
        <OpenFolderIcon size={ICON_SIZE.large} />
      </IconBadge>
      <h3 className={STATE_STYLES.heading}>{tr(headingKey)}</h3>
      <p className={STATE_STYLES.confirmBody}>{descriptionText}</p>
      {plan.existing ? (
        <p className={STATE_STYLES.confirmNote}>
          {tr("settings.storage.move_existing")}
        </p>
      ) : null}
      <div className={STATE_STYLES.actions}>
        <PrimaryButton
          variant="secondary"
          size="default"
          type="button"
          onClick={onCancel}
          className={STATE_STYLES.actionButton}
        >
          {tr("settings.storage.move_cancel")}
        </PrimaryButton>
        <PrimaryButton
          variant="primary"
          size="default"
          type="button"
          onClick={onConfirm}
          className={STATE_STYLES.actionButton}
        >
          {tr("settings.storage.move_confirm")}
        </PrimaryButton>
      </div>
    </StatusPanel>
  );
}

function ClearingState({
  kind,
  progress,
  tr,
}: {
  kind: ClearKind;
  progress: number;
  tr: Translate;
}) {
  const copy = CLEAR_COPY[kind];
  return (
    <StatusPanel>
      <CleaningDuck diameter={DUCK_SIZE.clearing} />
      <h3 className={STATE_STYLES.clearingTitle}>{tr(copy.working)}</h3>
      <p className={STATE_STYLES.clearingBody}>{tr(copy.workingDesc)}</p>
      <div className={STATE_STYLES.progressTrack}>
        <div
          className={STATE_STYLES.progressFill}
          style={{ width: `${progress}%` }}
        />
      </div>
    </StatusPanel>
  );
}

function ClearedState({
  freedBytes,
  kind,
  tr,
  onDone,
}: {
  freedBytes: number;
  kind: ClearKind;
  tr: Translate;
  onDone: () => void;
}) {
  const copy = CLEAR_COPY[kind];
  const heading =
    freedBytes > 0
      ? tr("settings.storage.freed_title", {
          size: String(cacheApi.formatStorageBytes(freedBytes)),
        })
      : tr(copy.done);
  return (
    <StatusPanel>
      <IconBadge>
        <CircleCheck size={ICON_SIZE.check} weight="Bold" />
      </IconBadge>
      <h3 className={STATE_STYLES.heading}>{heading}</h3>
      <p className={STATE_STYLES.body}>{tr(copy.doneDesc)}</p>
      <PrimaryButton
        variant="secondary"
        size="default"
        type="button"
        onClick={onDone}
        className={STATE_STYLES.doneButton}
      >
        {tr("settings.storage.done_button")}
      </PrimaryButton>
    </StatusPanel>
  );
}

export const StorageTab = ({
  searchQuery: filterQuery,
}: {
  searchQuery?: string;
}) => {
  const { t: tr } = useI18n();
  const { toast: notify } = useToast();
  const lowQuality = useLowQualityMode();

  const savedTotal = useSavedLibraryStore((state) => state.records.length);
  const sharedTotal = useSavedLibraryStore((state) => state.sharedCount);
  const showCachedOnline = useCachedLibraryStore(
    (store) => store.visibleOnline,
  );
  const toggleCachedOnline = useCachedLibraryStore(
    (store) => store.setVisibleOnline,
  );

  const { analytics, refresh } = useAnalyticsFeed({
    savedCount: savedTotal,
    sharedCount: sharedTotal,
    t: tr,
    toast: notify,
  });

  const { cacheCategories, musicCategories } = useMemo(
    () => partitionCategories(analytics),
    [analytics],
  );
  const cacheTotalBytes = totalBytes(cacheCategories);
  const musicTotalBytes = totalBytes(musicCategories);
  const songBytes = useMemo(
    () => averageSongBytes(musicCategories),
    [musicCategories],
  );

  const [isClearing, setIsClearing] = useState(false);
  const [activeKind, setActiveKind] = useState<ClearKind>("cache");
  const [progress, setProgress] = useState(0);
  const [freed, setFreed] = useState<number | null>(null);
  const [limitBytes, setLimitBytes] = useState<number>(() =>
    cacheApi.getAudioCacheLimitBytes(),
  );
  const limitSongs = useSongEstimate(limitBytes, songBytes);
  const limitDescription =
    limitBytes > 0
      ? tr("settings.storage.cache_limit_hint", { count: limitSongs })
      : tr("settings.storage.cache_limit_unlimited");

  const {
    location,
    pendingMove,
    setPendingMove,
    picking,
    setPicking,
    moving,
    setMoving,
  } = useFolderLocation(tr, notify);
  const rootElementRef = useRef<HTMLDivElement>(null);

  const handleLimitChange = async (nextLimit: number) => {
    setLimitBytes(nextLimit);
    await cacheApi.setAudioCacheLimitBytes(nextLimit);
    await refresh();
  };

  const runClear = async (
    kind: ClearKind,
    expected: number,
    work: () => Promise<unknown>,
  ) => {
    setActiveKind(kind);
    setIsClearing(true);
    setProgress(15);

    try {
      setProgress(40);
      await Promise.all([work(), pause(TIMING.settle)]);
      setProgress(80);

      await pause(TIMING.finish);
      setProgress(100);
      await pause(TIMING.done);

      await refresh();
      setIsClearing(false);
      setFreed(expected);
    } catch {
      setIsClearing(false);
      notify(tr(CLEAR_COPY[kind].error), "error");
      void refresh();
    }
  };

  const removeCategory = (
    kind: StorageRemoveKind,
    bytes: number,
    remove: () => Promise<unknown>,
  ) => {
    void runClear(kind, bytes, remove);
  };

  const clearCache = () => {
    const ids = cacheCategories.map((category) => category.id);
    if (ids.length === 0) {
      return;
    }
    void runClear("cache", cacheTotalBytes, () =>
      cacheApi.clearStorageCategories(ids),
    );
  };

  const beginMove = async (resetMode: boolean) => {
    if (picking) return;
    setPicking(true);
    const plan = resetMode
      ? await cacheApi.planStorageReset()
      : await cacheApi.pickStorageLocation();
    setPicking(false);
    if (plan.status !== "ok") {
      explainMoveIssue(plan, tr, notify);
      return;
    }
    const scrollMode = lowQuality ? "auto" : "smooth";
    findScrollParent(rootElementRef.current)?.scrollTo({
      top: 0,
      behavior: scrollMode,
    });
    setPendingMove({ plan, reset: resetMode });
  };

  const finishMove = async () => {
    if (!pendingMove) return;
    setMoving(true);
    const moveStatus = await cacheApi.applyStorageLocation(
      pendingMove.plan.target,
    );
    if (moveStatus === "moving") return;
    setMoving(false);
    setPendingMove(null);
    explainMoveIssue(
      { status: moveStatus as cacheApi.LocationPlan["status"] },
      tr,
      notify,
    );
  };

  const openStorageFolder = async () => {
    const openedFolder = await cacheApi.openCacheFolder();
    if (!openedFolder) notify(tr("settings.connection.open_folder"), "info");
  };

  const locationTitle = location?.custom ? location.dir : undefined;

  return (
    <div ref={rootElementRef} className={LAYOUT.root}>
      <PresenceGroup mode={PRESENCE_MODE} initial={false}>
        {moving ? (
          <MovingState key="moving" lowQuality={lowQuality} tr={tr} />
        ) : pendingMove ? (
          <ConfirmMoveState
            key="confirm-move"
            pendingMove={pendingMove}
            tr={tr}
            onCancel={() => setPendingMove(null)}
            onConfirm={() => void finishMove()}
          />
        ) : isClearing ? (
          <ClearingState
            key="clearing"
            kind={activeKind}
            progress={progress}
            tr={tr}
          />
        ) : freed !== null ? (
          <ClearedState
            key="cleared"
            freedBytes={freed}
            kind={activeKind}
            tr={tr}
            onDone={() => setFreed(null)}
          />
        ) : (
          <frameMotion.div key="main" {...FADE} className={LAYOUT.mainView}>
            {filterQuery?.trim() ? null : (
              <StorageOverview
                musicBytes={musicTotalBytes}
                cacheBytes={cacheTotalBytes}
                freeBytes={analytics?.freeBytes ?? undefined}
              />
            )}

            <DownloadsPanelSection
              songBytes={songBytes}
              liked={pickCategory(musicCategories, "liked")}
              local={pickCategory(musicCategories, "local")}
              shared={pickCategory(musicCategories, "shared")}
              onRemove={removeCategory}
              searchQuery={filterQuery}
            />

            <SettingsGroup
              label={tr("settings.storage.cache_title")}
              action={
                <FolderActionButton
                  label={tr("settings.storage.open_folder_short")}
                  onOpen={() => void openStorageFolder()}
                />
              }
            >
              <SettingsRowItem
                title={tr("settings.storage.cache_row_title")}
                description={tr("settings.storage.cache_row_desc")}
                explained
                titleKey={"settings.storage.cache_row_title"}
                descKey={"settings.storage.cache_row_desc"}
                searchQuery={filterQuery}
                control={
                  <SizeActionControl
                    bytes={cacheTotalBytes}
                    actionLabel={tr("settings.storage.clear")}
                    confirmLabel={tr("settings.storage.clear_size", {
                      size: String(
                        cacheApi.formatStorageBytes(cacheTotalBytes),
                      ),
                    })}
                    disabled={cacheTotalBytes === 0}
                    onConfirm={clearCache}
                  />
                }
              />
              <SettingsRowItem
                title={tr("settings.storage.cache_limit")}
                description={limitDescription}
                explained
                titleKey={"settings.storage.cache_limit"}
                searchQuery={filterQuery}
                control={
                  <PresetChoices
                    ariaLabel={tr("settings.storage.cache_limit")}
                    size="md"
                    fill={false}
                    value={limitBytes}
                    onChange={(nextValue) => void handleLimitChange(nextValue)}
                    options={limitOptions(tr)}
                  />
                }
              />
              <SettingsRowItem
                title={tr("settings.storage.location")}
                description={describeLocation(location, tr)}
                explained
                titleKey={"settings.storage.location"}
                descKey={"settings.storage.location_desc"}
                searchQuery={filterQuery}
                control={
                  <div className={STATE_STYLES.locationControls}>
                    {location?.custom ? (
                      <LocationPillButton
                        label={tr("settings.storage.location_reset")}
                        actionLabel={tr("settings.storage.location_reset")}
                        busy={picking}
                        onClick={() => void beginMove(true)}
                      />
                    ) : null}
                    <LocationPillButton
                      label={
                        location?.custom
                          ? compactPath(location.dir)
                          : tr("settings.storage.location_default")
                      }
                      title={locationTitle}
                      actionLabel={tr("settings.storage.location_change")}
                      busy={picking}
                      onClick={() => void beginMove(false)}
                    />
                  </div>
                }
              />
              <SettingsRowItem
                title={tr("settings.storage.cached_in_library")}
                description={tr("settings.storage.cached_in_library_desc")}
                explained
                titleKey={"settings.storage.cached_in_library"}
                descKey={"settings.storage.cached_in_library_desc"}
                searchQuery={filterQuery}
                control={
                  <ToggleSwitch
                    variant="rd"
                    checked={showCachedOnline}
                    onChange={toggleCachedOnline}
                    ariaLabel={tr("settings.storage.cached_in_library")}
                  />
                }
              />
            </SettingsGroup>
          </frameMotion.div>
        )}
      </PresenceGroup>
    </div>
  );
};
