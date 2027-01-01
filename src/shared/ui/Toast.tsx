import {
  createContext as makeContext,
  useCallback as useCb,
  useContext as useCtx,
  useEffect as useEff,
  useLayoutEffect as useLayoutEff,
  useMemo as useMemoVal,
  useRef as useBox,
  useState as useS,
  type ReactNode as Child,
} from "react";
import { useNavigate as useNav } from "react-router-dom";
import {
  AnimatePresence as Presence,
  motion as M,
  useMotionValue as useMotion,
} from "framer-motion";
import { useTranslation as useTr } from "@/languages";
import { api as backend } from "@/shared/api";
import { useImportStore as useImports } from "@/features/library/store/importStore";
import { useModalStore as useModals } from "@/features/library/store/modalStore";
import Scrollable from "./ScrollableText";

type ToastVariantName =
  "success" | "info" | "error" | "checkmark" | "loading" | "loader";

export type ToastVariant = ToastVariantName;

type ToastKey = string | number;
type ToastIcon = Child | "info" | "error" | "checkmark" | "loader";
type Tr = (key: string, params?: Record<string, string | number>) => string;

interface ToastActionShape {
  label: string;
  onClick: () => void;
  icon?: Child;
}

export type ToastAction = ToastActionShape;

interface ToastOptionsShape {
  id?: ToastKey;
  duration?: number;
  description?: string;
  action?: ToastActionShape;
  button?: ToastActionShape;
  icon?: ToastIcon;
  onClick?: () => void;
  onDismiss?: () => void;
  inSettings?: boolean;
}

export type ToastOptions = ToastOptionsShape;

type ToastEntry = ToastOptionsShape & {
  id: ToastKey;
  message: string;
  variant: ToastVariantName;
  duration: number;
};

interface ToastCallableShape {
  (
    message: string,
    variantOrOptions?: ToastVariantName | ToastOptionsShape,
    options?: ToastOptionsShape,
  ): void;
  success: (message: string, settings?: ToastOptionsShape) => void;
  checkmark: (message: string, settings?: ToastOptionsShape) => void;
  loader: (message: string, settings?: ToastOptionsShape) => void;
  loading: (message: string, settings?: ToastOptionsShape) => void;
  error: (message: string, settings?: ToastOptionsShape) => void;
  info: (message: string, settings?: ToastOptionsShape) => void;
}

export type ToastCallable = ToastCallableShape;

interface ToastCtx {
  toast: ToastCallable;
  dismiss: (id: ToastKey) => void;
}

const ToastDeckContext = makeContext<ToastCtx | null>(null);

const SHOW_EVENT = "air:toast";
const HIDE_EVENT = "air:toast-dismiss";
const BATCH_LIMIT = 6;
const VISIBLE_SLOTS = 3;
const BASE_DURATION = 3000;

// icon names that also select the toast variant when passed as the icon
const ICON_KINDS: ReadonlySet<string> = new Set([
  "checkmark",
  "loader",
  "info",
  "error",
]);

function decodeToastArgs(
  firstArg?: ToastVariantName | ToastOptionsShape,
  secondArg?: ToastOptionsShape,
): { variant: ToastVariantName; options?: ToastOptionsShape } {
  if (typeof firstArg === "string") {
    return { variant: firstArg, options: secondArg };
  }
  if (!firstArg || typeof firstArg !== "object") {
    return { variant: "info", options: secondArg };
  }
  const chosenIcon = firstArg.icon;
  let resolvedVariant: ToastVariantName = "info";
  if (typeof chosenIcon === "string" && ICON_KINDS.has(chosenIcon)) {
    resolvedVariant = chosenIcon as ToastVariantName;
  }
  return { variant: resolvedVariant, options: firstArg };
}

function dispatchToast(
  message: string,
  variantOrOptions?: ToastVariantName | ToastOptionsShape,
  maybeOptions?: ToastOptionsShape,
) {
  if (typeof window === "undefined") {
    return;
  }
  const { variant, options } = decodeToastArgs(variantOrOptions, maybeOptions);
  const detail = { message, variant, options };
  window.dispatchEvent(new CustomEvent(SHOW_EVENT, { detail }));
}

export function dismissToast(id: ToastKey) {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new CustomEvent(HIDE_EVENT, { detail: { id } }));
}

// variants that receive a shorthand method on toast functions
const SHORTCUT_KINDS = [
  "checkmark",
  "loader",
  "loading",
  "success",
  "error",
  "info",
] as const;

type ShortcutFn = (message: string, options?: ToastOptionsShape) => void;
type ShortcutMap = Record<(typeof SHORTCUT_KINDS)[number], ShortcutFn>;

function buildShortcutTable(
  dispatch: (
    message: string,
    variant: ToastVariantName,
    options?: ToastOptionsShape,
  ) => void,
): ShortcutMap {
  const table: Record<string, ShortcutFn> = {};
  for (const kind of SHORTCUT_KINDS) {
    table[kind] = (message, settings) => dispatch(message, kind, settings);
  }
  return table as ShortcutMap;
}

export const showToast: ToastCallableShape & {
  dismiss: (id: ToastKey) => void;
} = Object.assign(dispatchToast, buildShortcutTable(dispatchToast), {
  dismiss: dismissToast,
});

// a duration that never runs out: the toast stays until it is closed
const PERSISTENT_MS = 999999;

export const TOAST_PERSISTENT = PERSISTENT_MS;

// over the limit the oldest timed toasts go; persistent ones are never dropped
function pruneQueue(list: ToastEntry[]): ToastEntry[] {
  const kept = [...list];
  for (let i = kept.length - 1; i >= 0 && kept.length > BATCH_LIMIT; i -= 1) {
    if (kept[i]!.duration < PERSISTENT_MS) kept.splice(i, 1);
  }
  return kept;
}

const SWIPE_MIN_OFFSET = -12;
const SWIPE_MIN_VELOCITY = -120;

// ---------- glyphs ----------

const SPINNER_ARC =
  "M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z";

const SVG_BASE = {
  width: "16",
  height: "16",
  viewBox: "0 0 24 24",
  fill: "none",
} as const;

function PathGlyph({ path }: { path: string }) {
  return (
    <svg {...SVG_BASE}>
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TickGlyph() {
  return <PathGlyph path="M20 6L9 17l-5-5" />;
}

function XGlyph() {
  return <PathGlyph path="M18 6L6 18M6 6l12 12" />;
}

function NoteGlyph() {
  return (
    <svg {...SVG_BASE}>
      <circle r="9" cx="12" cy="12" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 11v5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle r="1.3" fill="currentColor" cx="12" cy="7.8" />
    </svg>
  );
}

function SpinGlyph() {
  return (
    <svg {...SVG_BASE} className="animate-spin">
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path className="opacity-75" fill="currentColor" d={SPINNER_ARC} />
    </svg>
  );
}

// fills the name placeholders when no i18n provider is mounted
function interpolateParams(
  key: string,
  params?: Record<string, string | number>,
): string {
  if (!params) {
    return key;
  }
  let text = key;
  for (const [name, value] of Object.entries(params)) {
    text = text.replace(`{${name}}`, String(value));
  }
  return text;
}

function useSafeT(): { t: Tr } {
  try {
    return useTr();
  } catch {
    return { t: interpolateParams };
  }
}

export { Scrollable as ScrollableText };

// ---------- import job bridge ----------

type ImportJob = NonNullable<ReturnType<typeof useImports.getState>["job"]>;

const IMPORT_CARD_ID = "import-job-card";
const IMPORT_DONE_MS = 5000;
const IMPORT_FAIL_MS = 7000;

// status to title key; anything not listed reads as the failure title
const IMPORT_TITLES: Record<string, string> = {
  completed: "import.status_completed",
  queued: "import.status_queued",
  running: "import.status_running",
  awaiting_decision: "import.status_awaiting_decision",
  finalizing: "import.status_finalizing",
};

const IMPORT_SUBTITLES: Record<string, string> = {
  queued: "import.status_queued_sub",
  awaiting_decision: "import.status_awaiting_sub",
  finalizing: "import.status_finalizing_sub",
};

function importTitle(job: ImportJob, tr: Tr): string {
  return tr(IMPORT_TITLES[job.status] ?? "import.status_failed");
}

function completedSubtitle(job: ImportJob, tr: Tr): string {
  const result = job.result;
  if (result?.overLimit) {
    return tr("import.status_completed_over_limit", {
      added: result.imported,
      left: result.overLimit,
    });
  }
  if (result?.imported) {
    return tr("import.status_completed_sub", {
      count: result.imported,
      total: result.total || result.imported,
    });
  }
  return tr("import.status_completed_sub_empty");
}

// the one-line status under the import title
function importSubtitle(job: ImportJob, tr: Tr): string {
  if (job.status === "failed") {
    if (job.error?.code === "NO_MATCHES") return tr("import.error_no_matches");
    return job.error?.message || tr("import.status_failed_sub");
  }
  const fixedKey = IMPORT_SUBTITLES[job.status];
  if (fixedKey) return tr(fixedKey);
  if (job.status === "running") {
    const total = job.result?.total;
    if (!total) return tr("import.status_searching_sub");
    return tr("import.status_running_progress", {
      count: job.result?.imported ?? 0,
      total,
    });
  }
  if (job.status === "completed") return completedSubtitle(job, tr);
  return "";
}

interface BridgeProps {
  onToast: (
    message: string,
    variantOrOptions?: ToastVariantName | ToastOptionsShape,
    options?: ToastOptionsShape,
  ) => void;
  onDismiss: (id: ToastKey) => void;
}

function ImportCardBridge({
  onToast: notify,
  onDismiss: dismiss,
}: BridgeProps) {
  const { t: tr } = useSafeT();
  const navigate = useNav();
  const job = useImports((state) => state.job);
  const resetJob = useImports((state) => state.reset);
  const openImportReview = useModals((state) => state.openImportReview);
  const reviewOpen = useModals((state) => state.importReviewOpen);

  const [dismissedQueued, setDismissedQueued] = useS<string | null>(null);
  const [dismissedProgress, setDismissedProgress] = useS<string | null>(null);
  const [opening, setOpening] = useS(false);

  const openReview = useCb(async () => {
    if (!job || opening) return;
    setOpening(true);
    try {
      const snapshot = useImports.getState();
      const items = snapshot.reviewItems;
      const approved = snapshot.approvedTracks ?? undefined;
      if (items && items.length > 0) {
        openImportReview(job.id, items, approved);
        return;
      }
      const res = await backend.getPlaylistImportReview(job.id);
      openImportReview(job.id, res.items, approved);
    } catch {
      const snapshot = useImports.getState();
      openImportReview(
        job.id,
        snapshot.reviewItems ?? undefined,
        snapshot.approvedTracks ?? undefined,
      );
    } finally {
      setOpening(false);
    }
  }, [job, opening, openImportReview]);

  const status = job?.status;
  // hidden once the card was closed for this job and status, or while review is open
  const dismissed =
    (status === "queued" && dismissedQueued === job?.id) ||
    (status === "running" && dismissedProgress === job?.id);
  const hiddenForReview = status === "awaiting_decision" && reviewOpen;
  const visible = Boolean(job) && !dismissed && !hiddenForReview;

  const title = job ? importTitle(job, tr) : "";
  const subtitle = job ? importSubtitle(job, tr) : "";

  useEff(() => {
    if (!visible || !job) {
      dismiss(IMPORT_CARD_ID);
      return;
    }
    const card = {
      id: IMPORT_CARD_ID,
      description: subtitle,
      duration: TOAST_PERSISTENT,
    };
    switch (job.status) {
      case "queued":
        notify(title, "loader", {
          ...card,
          onDismiss: () => setDismissedQueued(job.id),
        });
        return;
      case "running":
      case "finalizing":
        notify(title, "loader", {
          ...card,
          onDismiss: () => setDismissedProgress(job.id),
        });
        return;
      case "awaiting_decision":
        notify(title, "info", {
          ...card,
          action: {
            label: tr("import.review_action"),
            onClick: () => void openReview(),
          },
          onDismiss: () => setDismissedProgress(job.id),
        });
        return;
      case "completed":
        notify(title, "checkmark", {
          ...card,
          duration: IMPORT_DONE_MS,
          action: job.playlistId
            ? {
                label: tr("import.view_playlist"),
                onClick: () => {
                  const playlistPath = `/library/playlist?id=${encodeURIComponent(job.playlistId!)}`;
                  navigate(playlistPath);
                  resetJob();
                },
              }
            : undefined,
          onDismiss: resetJob,
        });
        return;
      case "failed":
        notify(title, "error", {
          ...card,
          duration: IMPORT_FAIL_MS,
          onDismiss: resetJob,
        });
        return;
    }
  }, [
    visible,
    job,
    title,
    subtitle,
    openReview,
    navigate,
    dismiss,
    notify,
    resetJob,
    tr,
  ]);

  return null;
}

// ---------- deck ----------

const STACK_Y = [0, 8, 15] as const;
const STACK_SCALE = [1, 0.96, 0.92] as const;
const STACK_ALPHA = [1, 0.95, 0.75] as const;
const SETTINGS_SHIFT_Y = -19;

const SPRING_IN = {
  type: "spring" as const,
  stiffness: 480,
  damping: 38,
  mass: 0.8,
};
const SWIPE_OUT = { duration: 0.18, ease: "easeIn" as const };
const CARD_TRANSFORM_ORIGIN = "bottom center";
const CARD_MAX_WIDTH = "min(520px, calc(100vw - 32px))";
const DRAG_BOUNDS = { top: 0, bottom: 0 };
const DRAG_SENSITIVITY = { top: 0.85, bottom: 0.08 };

/** everything a card renders; when none of it changed, an update is a no-op */
function isSameCard(prev: ToastEntry, next: ToastEntry): boolean {
  const labelOf = (entry: ToastEntry) => entry.action?.label;
  return (
    prev.variant === next.variant &&
    prev.duration === next.duration &&
    prev.message === next.message &&
    prev.description === next.description &&
    labelOf(prev) === labelOf(next) &&
    Boolean(prev.onClick) === Boolean(next.onClick)
  );
}

// plain card classes, kept as constants so the markup below stays short
const DECK_WRAP =
  "fixed top-[44px] left-1/2 -translate-x-1/2 z-[9999] pointer-events-none";
const DECK_GRID =
  "relative grid grid-cols-1 grid-rows-1 items-start justify-items-center";
const CARD_ROW = "flex min-w-0 flex-1 items-center gap-[6px]";
const CARD_ACTOR = "flex min-w-0 shrink items-center gap-[8px]";
const CARD_ICON_WRAP =
  "flex shrink-0 items-center justify-center text-text-tertiary";
const CARD_BUTTON =
  "flex h-[28px] min-w-0 shrink items-center gap-[8px] rounded-lg pl-[6px] pr-[10px] border-0 bg-transparent text-left cursor-pointer transition-all hover:bg-border-alpha-14 active:scale-[0.96]";
const CARD_DOT =
  "shrink-0 text-text-tertiary text-[12.5px] leading-tight translate-y-[1px]";
const CARD_DESC =
  "block min-w-0 max-w-[260px] truncate text-text-tertiary text-[12.5px] leading-tight translate-y-[1px]";
const CARD_ACTION =
  "inline-flex shrink-0 items-center justify-center gap-[4px] px-[10px] h-[28px] rounded-lg text-[12.5px] font-[600] bg-border-alpha-14 hover:bg-border-alpha-33 text-text-primary active:scale-[0.96] transition-all border-0 cursor-pointer";

export function ToastProvider({ children }: { children: Child }) {
  const [toasts, setToasts] = useS<ToastEntry[]>([]);
  const idRef = useBox(0);

  const dropToast = useCb((id: ToastKey) => {
    setToasts((current) => {
      const present = current.some((entry) => entry.id === id);
      return present ? current.filter((entry) => entry.id !== id) : current;
    });
  }, []);

  const pushToast = useCb(
    (
      message: string,
      variantOrOptions?: ToastVariantName | ToastOptionsShape,
      maybeOptions?: ToastOptionsShape,
    ) => {
      const { variant: nextVariant, options: nextOptions } = decodeToastArgs(
        variantOrOptions,
        maybeOptions,
      );
      const id = nextOptions?.id ?? ++idRef.current;
      const spinnerLike =
        nextVariant === "loading" ||
        nextVariant === "loader" ||
        nextOptions?.icon === "loader";
      const duration =
        nextOptions?.duration ??
        (spinnerLike ? TOAST_PERSISTENT : BASE_DURATION);
      const inSettings =
        nextOptions?.inSettings ?? Boolean(useModals.getState().settingsOpen);

      setToasts((current) => {
        const idx = current.findIndex((entry) => entry.id === id);
        const item: ToastEntry = {
          ...nextOptions,
          id,
          message,
          variant: nextVariant,
          duration,
          action: nextOptions?.action ?? nextOptions?.button,
          button: nextOptions?.button ?? nextOptions?.action,
          inSettings,
        };
        if (idx < 0) return pruneQueue([item, ...current]);
        const existing = current[idx]!;
        if (isSameCard(existing, item)) return current;
        const next = current.slice();
        next[idx] = {
          ...item,
          inSettings: existing.inSettings ?? item.inSettings,
        };
        return next;
      });
    },
    [],
  );

  const toastApi = useMemoVal(
    () =>
      Object.assign(
        (
          message: string,
          variantOrOptions?: ToastVariantName | ToastOptionsShape,
          options?: ToastOptionsShape,
        ) => pushToast(message, variantOrOptions, options),
        buildShortcutTable(pushToast),
      ) as ToastCallable,
    [pushToast],
  );

  useEff(() => {
    const onCustomToast = (e: Event) => {
      const detail = (
        e as CustomEvent<{
          message: string;
          variant?: ToastVariantName;
          options?: ToastOptionsShape;
        }>
      ).detail;
      if (detail?.message) {
        pushToast(detail.message, detail.variant, detail.options);
      }
    };
    window.addEventListener(SHOW_EVENT, onCustomToast);
    return () => window.removeEventListener(SHOW_EVENT, onCustomToast);
  }, [pushToast]);

  useEff(() => {
    const onDismissRequest = (e: Event) => {
      const payload = (e as CustomEvent<{ id: ToastKey }>).detail;
      if (payload?.id !== undefined) {
        dropToast(payload.id);
      }
    };
    window.addEventListener(HIDE_EVENT, onDismissRequest);
    return () => window.removeEventListener(HIDE_EVENT, onDismissRequest);
  }, [dropToast]);

  const shownToasts = toasts.slice(0, VISIBLE_SLOTS);
  const [activeWidthPx, setActiveWidthPx] = useS<number | null>(null);
  const [activeHeightPx, setActiveHeightPx] = useS<number | null>(null);

  const handleMeasureActive = useCb((width: number, height: number) => {
    if (width > 0) {
      setActiveWidthPx((prev) => (prev === width ? prev : width));
    }
    if (height > 0) {
      setActiveHeightPx((prev) => (prev === height ? prev : height));
    }
  }, []);

  const [deckHovered, setHoverState] = useS(false);

  const headToast = toasts.length > 0 ? toasts[0]! : null;
  const headId = headToast?.id;
  const headDuration = headToast?.duration ?? 0;

  // the oldest timed toast leaves first; toasts waiting for a close never hold it up
  let tailToast: ToastEntry | null = null;
  let timedTotal = 0;
  for (let i = toasts.length - 1; i >= 0; i -= 1) {
    const entry = toasts[i]!;
    if (entry.duration >= TOAST_PERSISTENT) continue;
    timedTotal += 1;
    if (!tailToast) tailToast = entry;
  }
  const tailId = tailToast?.id;
  const tailDuration = tailToast?.duration ?? 0;

  // deadline of the top card; moved whenever a new toast takes the top slot
  const deadlineRef = useBox<number | null>(null);
  const lastHeadRef = useBox<ToastKey | null>(null);
  const pausedLeftRef = useBox<number | null>(null);

  if (lastHeadRef.current !== headId) {
    lastHeadRef.current = headId ?? null;
    const timed = Boolean(headToast) && headDuration < TOAST_PERSISTENT;
    if (timed) {
      deadlineRef.current = Date.now() + headDuration;
      pausedLeftRef.current = null;
    } else if (!headToast) {
      deadlineRef.current = null;
      pausedLeftRef.current = null;
    }
  }

  // hovering the deck freezes the countdown; leaving resumes with what was left
  useEff(() => {
    if (deckHovered) {
      if (deadlineRef.current !== null) {
        pausedLeftRef.current = Math.max(0, deadlineRef.current - Date.now());
      }
      return;
    }
    if (pausedLeftRef.current === null) return;
    deadlineRef.current = Date.now() + pausedLeftRef.current;
    pausedLeftRef.current = null;
  }, [deckHovered]);

  const queuePaused = deckHovered || !tailToast;

  useEff(() => {
    if (queuePaused || !tailToast) return;
    const outgoing = tailToast;

    let waitMs = tailDuration;
    const deadline = deadlineRef.current;
    if (deadline !== null && timedTotal > 0) {
      const remainingTotal = Math.max(50, deadline - Date.now());
      waitMs = Math.max(50, Math.round(remainingTotal / timedTotal));
    }

    const timeoutId = setTimeout(() => {
      outgoing.onDismiss?.();
      dropToast(outgoing.id);
    }, waitMs);

    return () => clearTimeout(timeoutId);
  }, [
    queuePaused,
    tailId,
    tailDuration,
    tailToast,
    timedTotal,
    headId,
    dropToast,
  ]);

  return (
    <ToastDeckContext.Provider value={{ toast: toastApi, dismiss: dropToast }}>
      {children}
      <div data-toast className={DECK_WRAP}>
        {/* every card sits in the one grid cell, so a leaving card never moves the others and
            finishes its exit in place */}
        <div className={DECK_GRID}>
          <Presence>
            {shownToasts.map((entry, slotIndex) => (
              <ToastCardView
                key={entry.id}
                item={entry}
                index={slotIndex}
                isTop={slotIndex === 0}
                activeWidthPx={activeWidthPx}
                activeHeightPx={activeHeightPx}
                notifyHover={setHoverState}
                reportSize={handleMeasureActive}
                onDismiss={() => dropToast(entry.id)}
              />
            ))}
          </Presence>
        </div>
      </div>
      <ImportCardBridge onToast={pushToast} onDismiss={dropToast} />
    </ToastDeckContext.Provider>
  );
}

interface CardProps {
  item: ToastEntry;
  index: number;
  isTop: boolean;
  activeWidthPx: number | null;
  activeHeightPx: number | null;
  notifyHover?: (hovered: boolean) => void;
  reportSize: (w: number, h: number) => void;
  onDismiss: () => void;
}

function buildCardClass(
  item: ToastEntry,
  hasAction: boolean,
  index: number,
): string {
  const padding =
    (item.onClick ? "pl-[5px]" : "pl-[12px]") +
    " " +
    (hasAction ? "pr-[5px]" : "pr-[12px]");
  const interaction =
    index === 0
      ? "pointer-events-auto " +
        (item.onClick ? "cursor-default" : "cursor-grab") +
        " active:cursor-grabbing"
      : "pointer-events-none select-none";
  return (
    "relative flex items-center gap-[8px] rounded-item bg-bg-elevated " +
    padding +
    " py-[5px] min-h-[38px] box-border " +
    interaction
  );
}

function ToastCardView(card: CardProps) {
  const {
    item,
    index,
    isTop,
    activeWidthPx,
    activeHeightPx,
    notifyHover,
    reportSize,
    onDismiss: onDismissCard,
  } = card;
  const cardRef = useBox<HTMLDivElement>(null);
  const draggedRef = useBox(false);
  // shared by the deck animation and the swipe, so a swipe can stop the drag spring-back
  const y = useMotion(0);

  useLayoutEff(() => {
    const element = cardRef.current;
    if (!isTop || !element) return;
    const report = () => {
      const node = cardRef.current;
      if (node && (node.offsetWidth > 0 || node.offsetHeight > 0)) {
        reportSize(node.offsetWidth, node.offsetHeight);
      }
    };
    report();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(report);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isTop, reportSize]);

  const dismiss = useCb(() => {
    item.onDismiss?.();
    onDismissCard();
  }, [item, onDismissCard]);

  const slot = Math.min(index, STACK_Y.length - 1);
  const verticalShift = item.inSettings ? SETTINGS_SHIFT_Y : 0;
  const yOffset = STACK_Y[slot]! + verticalShift;
  const scale = STACK_SCALE[slot]!;
  const opacity = STACK_ALPHA[slot]!;
  const layer = 30 - index * 10;
  const chosenAction = item.action ?? item.button;
  const cardClass = buildCardClass(item, Boolean(chosenAction), index);

  const titleClass =
    "block min-w-0 " +
    (item.description ? "max-w-[220px]" : "max-w-[380px]") +
    " shrink-0 truncate text-text-primary text-body font-[600] leading-tight";

  const actor = (
    <>
      <span
        className={CARD_ICON_WRAP}
        style={{ color: iconColorFor(item.variant, item.icon) }}
      >
        {renderIconFor(item.variant, item.icon)}
      </span>
      <span className={titleClass}>{item.message}</span>
    </>
  );

  const fromState =
    index === 0
      ? { opacity: 0, y: -20 + verticalShift, scale: 0.95 }
      : { opacity: 0, y: yOffset, scale };
  const restState = {
    opacity,
    y: yOffset,
    scale,
    transition: SPRING_IN,
  };
  const leaveState = {
    opacity: 0,
    y: -48 + verticalShift,
    scale: 0.92,
    transition: SWIPE_OUT,
  };
  const cardStyle = {
    y,
    gridArea: "1 / 1",
    zIndex: layer,
    transformOrigin: CARD_TRANSFORM_ORIGIN,
    maxWidth: CARD_MAX_WIDTH,
    minHeight: "38px",
    width: index > 0 && activeWidthPx ? activeWidthPx + "px" : undefined,
    height: index > 0 && activeHeightPx ? activeHeightPx + "px" : undefined,
  };

  return (
    <M.div
      ref={cardRef}
      layout
      initial={fromState}
      animate={restState}
      exit={leaveState}
      drag={index === 0 ? "y" : false}
      dragConstraints={DRAG_BOUNDS}
      dragElastic={DRAG_SENSITIVITY}
      onDragStart={() => {
        draggedRef.current = true;
        notifyHover?.(true);
      }}
      onDragEnd={(_, info) => {
        notifyHover?.(false);
        setTimeout(() => {
          draggedRef.current = false;
        }, 0);
        if (
          info.offset.y < SWIPE_MIN_OFFSET ||
          info.velocity.y < SWIPE_MIN_VELOCITY
        ) {
          // Stop the spring-back the drag began, otherwise the card would
          // reappear briefly before its exit animation takes it away.
          y.stop();
          dismiss();
        }
      }}
      onMouseEnter={() => notifyHover?.(true)}
      onMouseLeave={() => notifyHover?.(false)}
      data-no-window-drag
      className={cardClass}
      style={cardStyle}
    >
      <div className={CARD_ROW}>
        {item.onClick ? (
          <button
            type="button"
            onClick={() => {
              if (draggedRef.current) return;
              item.onClick?.();
            }}
            className={CARD_BUTTON}
          >
            {actor}
          </button>
        ) : (
          <div className={CARD_ACTOR}>{actor}</div>
        )}
        {item.description && (
          <>
            <span aria-hidden className={CARD_DOT}>
              Â·
            </span>
            <span className={CARD_DESC}>{item.description}</span>
          </>
        )}
      </div>
      {chosenAction && (
        <button
          type="button"
          onClick={() => {
            chosenAction.onClick?.();
            dismiss();
          }}
          className={CARD_ACTION}
        >
          {chosenAction.icon && <span>{chosenAction.icon}</span>}
          <span>{chosenAction.label}</span>
        </button>
      )}
    </M.div>
  );
}

// ---------- icon choice ----------

const GREEN_ICON = "#34A853";
const RED_ICON = "#EA4335";
const BLUE_ICON = "#4285F4";

const ICON_COLOR_BY_NAME: Record<string, string> = {
  success: GREEN_ICON,
  checkmark: GREEN_ICON,
  check: GREEN_ICON,
  error: RED_ICON,
  loading: BLUE_ICON,
  loader: BLUE_ICON,
  spinner: BLUE_ICON,
};

/** the name the icon is chosen by: a string icon overrides the variant */
function iconName(variant: ToastVariantName, overrideIcon?: ToastIcon): string {
  const raw = typeof overrideIcon === "string" ? overrideIcon : variant;
  return raw.toLowerCase();
}

function renderIconFor(
  variant: ToastVariantName,
  overrideIcon?: ToastIcon,
): Child {
  if (overrideIcon && typeof overrideIcon !== "string") {
    return overrideIcon;
  }
  const name = iconName(variant, overrideIcon);
  if (name === "success" || name === "checkmark" || name === "check") {
    return <TickGlyph />;
  }
  if (name === "loading" || name === "loader" || name === "spinner") {
    return <SpinGlyph />;
  }
  return name === "error" ? <XGlyph /> : <NoteGlyph />;
}

function iconColorFor(
  variant: ToastVariantName,
  overrideIcon?: ToastIcon,
): string | undefined {
  if (overrideIcon && typeof overrideIcon !== "string") {
    return undefined;
  }
  return ICON_COLOR_BY_NAME[iconName(variant, overrideIcon)];
}

export const useToast = () => {
  const ctx = useCtx(ToastDeckContext);
  if (!ctx) {
    return {
      toast: showToast as ToastCallableShape,
      dismiss: dismissToast,
    };
  }
  return ctx;
};
