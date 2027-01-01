import {
  useState as useS,
  useCallback as useCb,
  useMemo as useMem,
  useEffect as useEff,
  useRef as useBox,
} from "react";
import { motion as M, AnimatePresence as Presence } from "framer-motion";
import * as Solar from "@solar-icons/react";
import * as Ming from "@mingcute/react";
import { useTranslation as useTr } from "@/languages";
import {
  ConfirmPill as ConfirmButton,
  GROUP_HOVER_MUTED_CLASS as GROUP_MUTED,
  INTERACTIVE_TEXT_CLASS as INTERACTIVE_TEXT,
  QUIET_INTERACTIVE_TEXT_CLASS as QUIET_TEXT,
  SlidingPill as PillSlider,
  useToast as useToasts,
} from "@/shared/ui";
import * as sc from "@/features/shortcuts";
import { ShortcutRecorder as RecorderInput } from "@/features/shortcuts/ui/ShortcutRecorder";
import {
  SegmentedControl as SegmentPicker,
  SettingRow as PrefRow,
  SettingSection as PrefGroup,
} from "../controls";
import { useElementSize as useSizeOf } from "@/shared/hooks/useElementSize";

type StepOption = `${number}`;
type Scope = "mainApp" | "miniplayer" | "global";
type AppAction = keyof sc.MainAppShortcutsSettings;
type MiniAction = keyof sc.MiniplayerShortcutsSettings;
type GlobalAction = keyof sc.GlobalShortcutsSettings;
type CoreGlobalAction = Exclude<GlobalAction, sc.OptionalGlobalAction>;
type GlyphType = React.ComponentType<any>;
type ConflictCheck = (candidate: string) => { conflictWith: string } | null;

interface RowText {
  title: string;
  desc: string;
}

interface KeyRowItem {
  id: string;
  scope: Scope;
  title: string;
  desc: string;
  icon: GlyphType;
  value: string;
  defaultValue: string;
  onChange: (val: string) => void;
  onReset: () => void;
  validateCandidate: ConflictCheck;
  clearable?: boolean;
  status?: sc.GlobalShortcutState;
}

interface ScopeTabInfo {
  value: Scope;
  label: string;
  count: number;
}

interface VolumeProps {
  volumeHoldRepeats: boolean;
  onVolumeHoldRepeatsChange: (next: boolean) => void;
  volumeStep: sc.VolumeStep;
  onVolumeStepChange: (next: sc.VolumeStep) => void;
}

interface ScopeRowsInput<K extends string> {
  scope: Scope;
  ids: Record<K, string>;
  keys: readonly K[];
  values: Record<K, string>;
  defaults: Record<K, string>;
  labels: Record<string, RowText>;
  icons: Record<K, GlyphType>;
  onChange: (key: K, value: string) => void;
  onReset: (key: K) => void;
  validate: (key: K) => ConflictCheck;
}

interface GlobalRowsInput {
  actions: readonly GlobalAction[];
  ids?: Partial<Record<GlobalAction, string>>;
  optional: boolean;
  values: sc.GlobalShortcutsSettings;
  defaults: sc.GlobalShortcutsSettings;
  labels: Record<string, RowText>;
  icons: Record<GlobalAction, GlyphType>;
  status: Partial<Record<GlobalAction, sc.GlobalShortcutState>>;
  onChange: (action: GlobalAction, value: string) => void;
  onReset: (action: GlobalAction) => void;
  validate: (action: GlobalAction) => ConflictCheck;
}

interface RowsInput {
  global: sc.GlobalShortcutsSettings;
  mainApp: sc.MainAppShortcutsSettings;
  miniplayer: sc.MiniplayerShortcutsSettings;
  globalStatus: Partial<Record<GlobalAction, sc.GlobalShortcutState>>;
  labels: Record<string, RowText>;
  commitGlobalShortcut: (action: GlobalAction, value: string) => void;
  setMainAppShortcut: (action: AppAction, value: string) => void;
  setMiniplayerShortcut: (action: MiniAction, value: string) => void;
  resetShortcut: (scope: Scope, action: string) => void;
}

const LIST_HEIGHT_TWEEN = "height 260ms cubic-bezier(0.32, 0.72, 0, 1)";
const BAR_GAP_PX = 12;
const TOOL_GAP_PX = 8;
const SEARCH_MIN_W = 170;

const APP_ICONS: Record<AppAction, GlyphType> = {
  playPause: Solar.Play,
  nextTrack: Solar.SkipNext,
  prevTrack: Solar.SkipPrevious,
  seekForward: Ming.FastForwardLine,
  seekBackward: Ming.FastRewindLine,
  volumeUp: Solar.VolumeLoud,
  volumeDown: Solar.VolumeSmall,
  toggleMute: Solar.VolumeCross,
  search: Ming.Search2Line,
  toggleQueue: Ming.PlaylistFill,
  toggleFullscreen: Solar.MaximizeSquare,
};

const MINI_ICONS: Record<MiniAction, GlyphType> = {
  playPause: Solar.Play,
  nextTrack: Solar.SkipNext,
  prevTrack: Solar.SkipPrevious,
  likeTrack: Ming.HeartLine,
  seekForward: Ming.FastForwardLine,
  seekBackward: Ming.FastRewindLine,
  volumeUp: Solar.VolumeLoud,
  volumeDown: Solar.VolumeSmall,
  focusMainWindow: Ming.ExternalLinkLine,
};

const CORE_GLOBAL_ICONS: Record<CoreGlobalAction, GlyphType> = {
  toggleOverlay: Solar.Widget5,
  quickLikeSong: Ming.HeartFill,
};

const GLOBAL_ICONS: Record<GlobalAction, GlyphType> = {
  ...CORE_GLOBAL_ICONS,
  playPause: Solar.Play,
  nextTrack: Solar.SkipNext,
  prevTrack: Solar.SkipPrevious,
  seekForward: Ming.FastForwardLine,
  seekBackward: Ming.FastRewindLine,
  volumeUp: Solar.VolumeLoud,
  volumeDown: Solar.VolumeSmall,
  toggleMute: Solar.VolumeCross,
  showMainWindow: Ming.ExternalLinkLine,
};

const APP_ROW_IDS: Record<AppAction, string> = {
  playPause: "mainApp-playPause",
  nextTrack: "mainApp-nextTrack",
  prevTrack: "mainApp-prevTrack",
  seekForward: "mainApp-seekForward",
  seekBackward: "mainApp-seekBackward",
  volumeUp: "mainApp-volumeUp",
  volumeDown: "mainApp-volumeDown",
  toggleMute: "mainApp-toggleMute",
  search: "mainApp-search",
  toggleQueue: "mainApp-toggleQueue",
  toggleFullscreen: "mainApp-toggleFullscreen",
};

const MINI_ROW_IDS: Record<MiniAction, string> = {
  playPause: "miniplayer-playPause",
  nextTrack: "miniplayer-nextTrack",
  prevTrack: "miniplayer-prevTrack",
  likeTrack: "miniplayer-likeTrack",
  seekForward: "miniplayer-seekForward",
  seekBackward: "miniplayer-seekBackward",
  volumeUp: "miniplayer-volumeUp",
  volumeDown: "miniplayer-volumeDown",
  focusMainWindow: "miniplayer-focusMainWindow",
};

const CORE_GLOBAL_ROW_IDS: Record<CoreGlobalAction, string> = {
  toggleOverlay: "global-toggleOverlay",
  quickLikeSong: "global-quickLikeSong",
};

const APP_ACTION_LIST: readonly AppAction[] = [
  "playPause",
  "nextTrack",
  "prevTrack",
  "seekForward",
  "seekBackward",
  "volumeUp",
  "volumeDown",
  "toggleMute",
  "search",
  "toggleQueue",
  "toggleFullscreen",
];

const MINI_ACTION_LIST: readonly MiniAction[] = [
  "playPause",
  "nextTrack",
  "prevTrack",
  "likeTrack",
  "seekForward",
  "seekBackward",
  "volumeUp",
  "volumeDown",
  "focusMainWindow",
];

const CORE_GLOBAL_LIST: readonly CoreGlobalAction[] = [
  "toggleOverlay",
  "quickLikeSong",
];

/** Translation key pairs for every shortcut action, keyed by action name. */
const ACTION_KEYS = {
  toggleOverlay: [
    "settings.shortcuts.toggle_overlay",
    "settings.shortcuts.toggle_overlay_desc",
  ],
  quickLikeSong: [
    "settings.shortcuts.quick_like_song",
    "settings.shortcuts.quick_like_song_desc",
  ],
  playPause: [
    "settings.shortcuts.play_pause",
    "settings.shortcuts.play_pause_desc",
  ],
  nextTrack: [
    "settings.shortcuts.next_track",
    "settings.shortcuts.next_track_desc",
  ],
  prevTrack: [
    "settings.shortcuts.prev_track",
    "settings.shortcuts.prev_track_desc",
  ],
  seekForward: [
    "settings.shortcuts.seek_forward",
    "settings.shortcuts.seek_forward_desc",
  ],
  seekBackward: [
    "settings.shortcuts.seek_backward",
    "settings.shortcuts.seek_backward_desc",
  ],
  volumeUp: [
    "settings.shortcuts.volume_up",
    "settings.shortcuts.volume_up_desc",
  ],
  volumeDown: [
    "settings.shortcuts.volume_down",
    "settings.shortcuts.volume_down_desc",
  ],
  toggleMute: [
    "settings.shortcuts.toggle_mute",
    "settings.shortcuts.toggle_mute_desc",
  ],
  showMainWindow: [
    "settings.shortcuts.show_main_window",
    "settings.shortcuts.show_main_window_desc",
  ],
  search: ["settings.shortcuts.search", "settings.shortcuts.search_desc"],
  toggleQueue: [
    "settings.shortcuts.toggle_queue",
    "settings.shortcuts.toggle_queue_desc",
  ],
  toggleFullscreen: [
    "settings.shortcuts.toggle_fullscreen",
    "settings.shortcuts.toggle_fullscreen_desc",
  ],
  likeTrack: [
    "settings.shortcuts.like_track",
    "settings.shortcuts.like_track_desc",
  ],
  focusMainWindow: [
    "settings.shortcuts.focus_main_window",
    "settings.shortcuts.focus_main_window_desc",
  ],
} satisfies Record<string, readonly [string, string]>;

const SCOPE_TINT: Record<Scope, string> = {
  global: "text-amber-300",
  mainApp: "text-text-tertiary",
  miniplayer: "text-purple-300",
};

const TAB_DEFS: ReadonlyArray<{ value: Scope; labelKey: string }> = [
  { value: "mainApp", labelKey: "settings.shortcuts.tab_main_app" },
  { value: "miniplayer", labelKey: "settings.shortcuts.tab_overlay" },
  { value: "global", labelKey: "settings.shortcuts.tab_global" },
];

const STATUS_KEYS: Record<string, string> = {
  taken: "settings.shortcuts.taken_by_other_app",
  invalid: "settings.shortcuts.invalid_global",
};

const REJECT_KEYS: Record<string, string> = {
  taken: "settings.shortcuts.taken_not_saved",
  invalid: "settings.shortcuts.invalid_not_saved",
};

const TOOLBAR_CLS =
  "relative flex flex-nowrap items-center justify-between gap-x-3 mt-[8px] mb-[6px] w-full min-w-0";
const OFFSCREEN_LABEL_CLS =
  "invisible pointer-events-none absolute left-0 top-0 grid px-[12px] text-body font-[500] whitespace-nowrap";
const SCOPE_TABS_CLS =
  "inline-flex h-[34px] items-center rounded-item bg-fill p-[3px] select-none shrink-0";
const TOOLBAR_TOOLS_CLS =
  "relative ml-auto flex min-w-0 flex-1 items-center justify-end gap-2";
const SEARCH_SHELL_CLS = `h-[34px] min-w-0 flex-1 overflow-hidden px-3 rounded-[10px] bg-fill flex items-center gap-2 transition-colors border-none outline-none ring-0`;
const SEARCH_FIELD_CLS =
  "w-full bg-transparent border-none outline-none text-body text-text-primary placeholder:text-text-tertiary p-0 min-w-0 truncate";
const CLEAR_SEARCH_CLS = `${QUIET_TEXT} transition-colors border-0 bg-transparent p-0 cursor-pointer flex items-center justify-center shrink-0`;
const COMPACT_RESET_CLS =
  "grid size-[34px] shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-fill p-0 text-text-secondary transition-colors duration-150 hover:bg-fill-hover hover:text-text-primary active:scale-95";
const TAB_BASE_CLS = `group relative inline-flex h-full items-center justify-center rounded-control`;
const TAB_COUNT_CLS = `text-caption font-normal tabular-nums leading-none transition-colors`;
const EMPTY_CLS = "w-full py-8 text-center text-text-tertiary text-body";
const ROW_CARD_CLS =
  "inline-flex min-h-[50px] items-center gap-[14px] rounded-[14px] bg-fill py-[8px] pl-[12px] pr-[8px] transition-colors group select-none cursor-pointer hover:bg-fill-hover";
const ROW_IDENTITY_CLS =
  "flex items-center gap-[10px] min-w-0 pointer-events-none";
const ROW_ICON_CLS =
  "text-text-primary shrink-0 flex items-center justify-center w-[22px] h-[22px]";
const ROW_TEXT_CLS = "flex flex-col gap-[2px] min-w-0";
const ROW_TITLE_CLS =
  "text-label font-[500] leading-tight text-text-primary truncate";
const ROW_STATUS_CLS =
  "text-[11px] font-[500] leading-none text-rose-500 dark:text-rose-400";
const SCOPE_BADGE_CLS = `text-[11px] font-[500] leading-none`;

const TAB_SPRING = {
  type: "spring",
  stiffness: 500,
  damping: 35,
  mass: 0.7,
} as const;
const LIST_FROM = { opacity: 0, y: 7 };
const LIST_TO = { opacity: 1, y: 0 };
const LIST_LEAVE = { opacity: 0, y: -4 };
const LIST_TWEEN = { duration: 0.12, ease: "easeOut" } as const;
const RESET_SPIN = {
  duration: 0.45,
  ease: [0.32, 0.72, 0, 1] as [number, number, number, number],
};

function toStepOption(step: sc.VolumeStep): StepOption {
  return String(Math.round(step * 100)) as StepOption;
}

function fromStepOption(option: StepOption): sc.VolumeStep {
  const seconds = Number(option) / 100;
  const match = sc.VOLUME_STEP_OPTIONS.find(
    (candidate) => candidate === seconds,
  );
  return match ?? sc.VOLUME_STEP_OPTIONS[2];
}

function makeConflictCheck<K extends string>(
  currentKey: K,
  values: Record<K, string>,
  labels: Record<K, RowText>,
): ConflictCheck {
  return (candidate) => {
    const target = sc.normalizeShortcutToEnglish(candidate).toLowerCase();
    const entries = Object.entries(values) as [K, string][];
    const conflict = entries.find(
      ([key, value]) =>
        key !== currentKey &&
        sc.normalizeShortcutToEnglish(value).toLowerCase() === target,
    );
    return conflict ? { conflictWith: labels[conflict[0]].title } : null;
  };
}

function makeScopeRows<K extends string>({
  scope,
  ids,
  keys,
  values,
  defaults,
  labels,
  icons,
  onChange,
  onReset,
  validate,
}: ScopeRowsInput<K>): KeyRowItem[] {
  return keys.map((key) => {
    const text = labels[key];
    return {
      id: ids[key],
      scope,
      title: text.title,
      desc: text.desc,
      icon: icons[key],
      value: values[key],
      defaultValue: defaults[key],
      onChange: (next) => onChange(key, next),
      onReset: () => onReset(key),
      validateCandidate: validate(key),
    };
  });
}

function makeGlobalRows({
  actions,
  ids,
  optional,
  values,
  defaults,
  labels,
  icons,
  status,
  onChange,
  onReset,
  validate,
}: GlobalRowsInput): KeyRowItem[] {
  return actions.map((action) => {
    const text = labels[action];
    const row: KeyRowItem = {
      id: ids?.[action] ?? `global-${action}`,
      scope: "global",
      title: text.title,
      desc: text.desc,
      icon: icons[action],
      value: values[action],
      defaultValue: defaults[action],
      status: optional && !values[action] ? undefined : status[action],
      onChange: (next) => onChange(action, next),
      onReset: () => onReset(action),
      validateCandidate: validate(action),
    };
    if (optional) row.clearable = true;
    return row;
  });
}

function useActionRows({
  global,
  mainApp,
  miniplayer,
  globalStatus,
  labels,
  commitGlobalShortcut,
  setMainAppShortcut,
  setMiniplayerShortcut,
  resetShortcut,
}: RowsInput): KeyRowItem[] {
  const validateGlobal = useCb(
    (action: GlobalAction) => makeConflictCheck(action, global, labels),
    [global, labels],
  );
  const validateMainApp = useCb(
    (action: AppAction) => makeConflictCheck(action, mainApp, labels),
    [mainApp, labels],
  );
  const validateMiniplayer = useCb(
    (action: MiniAction) => makeConflictCheck(action, miniplayer, labels),
    [miniplayer, labels],
  );

  return useMem(() => {
    const mainAppRows = makeScopeRows({
      scope: "mainApp",
      ids: APP_ROW_IDS,
      keys: APP_ACTION_LIST,
      values: mainApp,
      defaults: sc.DEFAULT_SHORTCUTS.mainApp,
      labels,
      icons: APP_ICONS,
      onChange: setMainAppShortcut,
      onReset: (action) => resetShortcut("mainApp", action),
      validate: validateMainApp,
    });
    const miniplayerRows = makeScopeRows({
      scope: "miniplayer",
      ids: MINI_ROW_IDS,
      keys: MINI_ACTION_LIST,
      values: miniplayer,
      defaults: sc.DEFAULT_SHORTCUTS.miniplayer,
      labels,
      icons: MINI_ICONS,
      onChange: setMiniplayerShortcut,
      onReset: (action) => resetShortcut("miniplayer", action),
      validate: validateMiniplayer,
    });
    const globalBase = {
      values: global,
      defaults: sc.DEFAULT_SHORTCUTS.global,
      labels,
      icons: GLOBAL_ICONS,
      status: globalStatus,
      onChange: commitGlobalShortcut,
      onReset: (action: GlobalAction) => resetShortcut("global", action),
      validate: validateGlobal,
    };
    const requiredGlobalRows = makeGlobalRows({
      ...globalBase,
      actions: CORE_GLOBAL_LIST,
      ids: CORE_GLOBAL_ROW_IDS,
      optional: false,
    });
    const optionalGlobalRows = makeGlobalRows({
      ...globalBase,
      actions: sc.OPTIONAL_GLOBAL_ACTIONS,
      optional: true,
    });
    return [
      ...mainAppRows,
      ...miniplayerRows,
      ...requiredGlobalRows,
      ...optionalGlobalRows,
    ];
  }, [
    global,
    mainApp,
    miniplayer,
    labels,
    globalStatus,
    commitGlobalShortcut,
    setMainAppShortcut,
    setMiniplayerShortcut,
    resetShortcut,
    validateGlobal,
    validateMainApp,
    validateMiniplayer,
  ]);
}

function useHeightResize(listHeight: number | undefined) {
  const [listResizing, setListResizing] = useS(false);
  const previousListHeight = useBox(listHeight);

  useEff(() => {
    const previous = previousListHeight.current;
    previousListHeight.current = listHeight;
    if (
      previous !== undefined &&
      listHeight !== undefined &&
      previous !== listHeight
    ) {
      setListResizing(true);
    }
  }, [listHeight]);

  return { listResizing, setListResizing };
}

function rowMatchesQuery(
  item: KeyRowItem,
  needle: string,
  scopeLabels: Record<Scope, string>,
): boolean {
  const fields = [item.title, item.desc, scopeLabels[item.scope], item.value];
  return fields.some((field) => field.toLowerCase().includes(needle));
}

function tabBtnClass(isRu: boolean, isActive: boolean): string {
  const padding = isRu ? "px-[11px]" : "px-[12px]";
  const tone = isActive ? "text-text-primary" : INTERACTIVE_TEXT;
  return `${TAB_BASE_CLS} ${padding} text-body leading-none transition-colors duration-150 border-0 bg-transparent cursor-pointer select-none ${tone}`;
}

function tabBadgeClass(isActive: boolean): string {
  const tone = isActive ? "text-text-secondary" : GROUP_MUTED;
  return `${TAB_COUNT_CLS} ${tone}`;
}

function scopeTagClass(scope: Scope): string {
  return `${SCOPE_BADGE_CLS} ${SCOPE_TINT[scope]}`;
}

function searchShellClass(compact: boolean): string {
  const maxWidth = compact ? "max-w-[260px]" : "max-w-[220px]";
  return `${SEARCH_SHELL_CLS} ${maxWidth}`;
}

function ScopeTabBar({
  tabs,
  activeScope,
  isSearching,
  isRu,
  onSelect,
  attachRef,
}: {
  tabs: ScopeTabInfo[];
  activeScope: Scope;
  isSearching: boolean;
  isRu: boolean;
  onSelect: (scope: Scope) => void;
  attachRef: (node: HTMLDivElement | null) => void;
}) {
  const { t: tr } = useTr();
  return (
    <div
      ref={attachRef}
      className={SCOPE_TABS_CLS}
      role="tablist"
      aria-label={tr("settings.shortcuts.scope_filter_label")}
    >
      {tabs.map((tab) => {
        const isActive = !isSearching && tab.value === activeScope;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelect(tab.value)}
            className={tabBtnClass(isRu, isActive)}
            style={{ fontWeight: 500 }}
          >
            {isActive && (
              <PillSlider
                as="div"
                layoutId="shortcutsScopeTab"
                className="rounded-control bg-fill-hover"
                transition={TAB_SPRING}
              />
            )}
            <span className="relative z-10 leading-none flex items-center gap-1.5">
              <span className="leading-none">{tab.label}</span>
              <span className={tabBadgeClass(isActive)}>{tab.count}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function ResetActions({
  compact,
  resetLabel,
  resetActionLabel,
  confirmLabel,
  onConfirm,
}: {
  compact: boolean;
  resetLabel: string;
  resetActionLabel: string;
  confirmLabel: string;
  onConfirm: () => void;
}) {
  const [resetSpins, setResetSpins] = useS(0);

  if (!compact) {
    return (
      <ConfirmButton
        className="h-[34px]"
        label={resetLabel}
        actionLabel={resetActionLabel}
        confirmLabel={confirmLabel}
        onConfirm={onConfirm}
      />
    );
  }

  const triggerReset = () => {
    setResetSpins((spins) => spins + 1);
    onConfirm();
  };

  return (
    <button
      type="button"
      onClick={triggerReset}
      aria-label={resetActionLabel}
      title={resetActionLabel}
      className={COMPACT_RESET_CLS}
    >
      <M.span
        className="grid place-items-center"
        initial={false}
        animate={{ rotate: resetSpins * -360 }}
        transition={RESET_SPIN}
      >
        <Solar.UndoLeftRound size={17} weight="Linear" />
      </M.span>
    </button>
  );
}

function ActionToolbar({
  tabs,
  activeScope,
  isSearching,
  isRu,
  searchQuery,
  onSearchQueryChange,
  onScopeSelect,
  onResetAll,
}: {
  tabs: ScopeTabInfo[];
  activeScope: Scope;
  isSearching: boolean;
  isRu: boolean;
  searchQuery: string;
  onSearchQueryChange: (next: string) => void;
  onScopeSelect: (scope: Scope) => void;
  onResetAll: () => void;
}) {
  const { t: tr } = useTr();
  const toolbarSize = useSizeOf<HTMLDivElement>();
  const scopeTabsSize = useSizeOf<HTMLDivElement>();
  const resetLabelSize = useSizeOf<HTMLSpanElement>();
  const compactToolbar = useMem(() => {
    const toolbar = toolbarSize.size;
    const scopeTabs = scopeTabsSize.size;
    const resetLabel = resetLabelSize.size;
    if (!toolbar || !scopeTabs || !resetLabel) return false;
    const neededWidth =
      scopeTabs.width +
      BAR_GAP_PX +
      SEARCH_MIN_W +
      TOOL_GAP_PX +
      resetLabel.width;
    return neededWidth > toolbar.width;
  }, [toolbarSize.size, scopeTabsSize.size, resetLabelSize.size]);

  const resetLabel = tr("settings.shortcuts.reset_all_button");
  const resetActionLabel = tr("settings.shortcuts.reset_all");

  const pickScope = (scope: Scope) => {
    if (searchQuery) onSearchQueryChange("");
    onScopeSelect(scope);
  };

  return (
    <div ref={toolbarSize.attach} className={TOOLBAR_CLS}>
      <span
        ref={resetLabelSize.attach}
        aria-hidden
        className={OFFSCREEN_LABEL_CLS}
      >
        <span className="col-start-1 row-start-1">{resetLabel}</span>
        <span className="col-start-1 row-start-1">{resetActionLabel}</span>
      </span>

      <ScopeTabBar
        tabs={tabs}
        activeScope={activeScope}
        isSearching={isSearching}
        isRu={isRu}
        onSelect={pickScope}
        attachRef={scopeTabsSize.attach}
      />

      <div className={TOOLBAR_TOOLS_CLS}>
        <div className={searchShellClass(compactToolbar)}>
          <Ming.Search2Line size={15} className="text-text-tertiary shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(ev) => onSearchQueryChange(ev.target.value)}
            placeholder={tr("settings.shortcuts.search_placeholder")}
            className={SEARCH_FIELD_CLS}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange("")}
              aria-label={tr("settings.shortcuts.clear_search")}
              className={CLEAR_SEARCH_CLS}
            >
              <Ming.CloseLine size={14} />
            </button>
          )}
        </div>

        <ResetActions
          compact={compactToolbar}
          resetLabel={resetLabel}
          resetActionLabel={resetActionLabel}
          confirmLabel={tr("common.confirm")}
          onConfirm={onResetAll}
        />
      </div>
    </div>
  );
}

function KeyRowCard({
  item,
  recording,
  scopeLabels,
  onToggleRecording,
  onRecordingChange,
  onValueChange,
}: {
  item: KeyRowItem;
  recording: boolean;
  scopeLabels: Record<Scope, string>;
  onToggleRecording: (id: string) => void;
  onRecordingChange: (id: string, recording: boolean) => void;
  onValueChange: (item: KeyRowItem, value: string) => void;
}) {
  const { t: tr } = useTr();
  const Glyph = item.icon;
  const status = item.status;
  const hasStatus = status === "taken" || status === "invalid";
  const statusText = hasStatus
    ? (STATUS_KEYS[status] ?? STATUS_KEYS.invalid)
    : null;

  return (
    <div
      data-shortcut-row={item.id}
      onClick={() => onToggleRecording(item.id)}
      className={ROW_CARD_CLS}
    >
      <div className={ROW_IDENTITY_CLS}>
        <span className={ROW_ICON_CLS}>
          <Glyph size={20} weight="Bold" />
        </span>
        <div className={ROW_TEXT_CLS}>
          <span className={ROW_TITLE_CLS}>{item.title}</span>
          {statusText ? (
            <span data-shortcut-status={item.status} className={ROW_STATUS_CLS}>
              {tr(statusText)}
            </span>
          ) : (
            <span className={scopeTagClass(item.scope)}>
              {scopeLabels[item.scope]}
            </span>
          )}
        </div>
      </div>

      <RecorderInput
        value={item.value}
        defaultValue={item.defaultValue}
        onChange={(value) => onValueChange(item, value)}
        onReset={item.onReset}
        isGlobal={item.scope === "global"}
        clearable={item.clearable}
        validateCandidate={item.validateCandidate}
        isRecording={recording}
        onRecordingChange={(next) => onRecordingChange(item.id, next)}
      />
    </div>
  );
}

function KeyRowList({
  items,
  activeScope,
  scopeLabels,
  isSearching,
  effectiveQuery,
  recordingId,
  listHeight,
  listResizing,
  attachList,
  onResizeEnd,
  onToggleRecording,
  onRecordingChange,
  onValueChange,
}: {
  items: KeyRowItem[];
  activeScope: Scope;
  scopeLabels: Record<Scope, string>;
  isSearching: boolean;
  effectiveQuery: string;
  recordingId: string | null;
  listHeight: number | undefined;
  listResizing: boolean;
  attachList: (node: HTMLDivElement | null) => void;
  onResizeEnd: () => void;
  onToggleRecording: (id: string) => void;
  onRecordingChange: (id: string, recording: boolean) => void;
  onValueChange: (item: KeyRowItem, value: string) => void;
}) {
  const { t: tr } = useTr();
  const listKey = isSearching ? `search:${effectiveQuery}` : activeScope;

  const handleTransitionEnd = (
    event: React.TransitionEvent<HTMLDivElement>,
  ) => {
    if (
      event.target === event.currentTarget &&
      event.propertyName === "height"
    ) {
      onResizeEnd();
    }
  };

  return (
    <div
      onTransitionEnd={handleTransitionEnd}
      style={{
        height: listHeight,
        transition: LIST_HEIGHT_TWEEN,
        overflow: listResizing ? "hidden" : "visible",
      }}
    >
      <div ref={attachList} className="relative">
        <Presence mode="popLayout" initial={false}>
          <M.div
            key={listKey}
            initial={LIST_FROM}
            animate={LIST_TO}
            exit={LIST_LEAVE}
            transition={LIST_TWEEN}
            className="flex flex-wrap gap-[8px] pt-[10px]"
          >
            {items.length === 0 ? (
              <div className={EMPTY_CLS}>{tr("search.no_results")}</div>
            ) : (
              items.map((item) => (
                <KeyRowCard
                  key={item.id}
                  item={item}
                  recording={recordingId === item.id}
                  scopeLabels={scopeLabels}
                  onToggleRecording={onToggleRecording}
                  onRecordingChange={onRecordingChange}
                  onValueChange={onValueChange}
                />
              ))
            )}
          </M.div>
        </Presence>
      </div>
    </div>
  );
}

function VolumePrefs({
  volumeHoldRepeats,
  onVolumeHoldRepeatsChange,
  volumeStep,
  onVolumeStepChange,
}: VolumeProps) {
  const { t: tr } = useTr();
  const holdOptions = useMem(
    () => [
      { value: "hold", label: tr("settings.shortcuts.volume_hold.hold") },
      { value: "press", label: tr("settings.shortcuts.volume_hold.press") },
    ],
    [tr],
  );
  const stepOptions = useMem(
    () =>
      sc.VOLUME_STEP_OPTIONS.map((step) => ({
        value: toStepOption(step),
        label: `${Math.round(step * 100)}%`,
      })),
    [],
  );

  return (
    <div className="mt-[18px]">
      <PrefGroup label={tr("settings.shortcuts.volume_section")}>
        <PrefRow
          title={tr("settings.shortcuts.volume_hold.title")}
          description={tr("settings.shortcuts.volume_hold.description")}
          titleKey="settings.shortcuts.volume_hold.title"
          descKey="settings.shortcuts.volume_hold.description"
          control={
            <SegmentPicker
              ariaLabel={tr("settings.shortcuts.volume_hold.title")}
              value={volumeHoldRepeats ? "hold" : "press"}
              onChange={(next) => onVolumeHoldRepeatsChange(next === "hold")}
              options={holdOptions}
            />
          }
        />
        <PrefRow
          title={tr("settings.shortcuts.volume_step.title")}
          description={tr("settings.shortcuts.volume_step.description")}
          titleKey="settings.shortcuts.volume_step.title"
          descKey="settings.shortcuts.volume_step.description"
          control={
            <SegmentPicker
              ariaLabel={tr("settings.shortcuts.volume_step.title")}
              value={toStepOption(volumeStep)}
              onChange={(next) => onVolumeStepChange(fromStepOption(next))}
              options={stepOptions}
            />
          }
        />
      </PrefGroup>
    </div>
  );
}

export function ShortcutsTab({
  searchQuery: externalQuery,
}: {
  searchQuery?: string;
}) {
  const { t: tr, locale } = useTr();
  const { toast } = useToasts();
  const isRu = locale === "ru";
  const [activeScope, setActiveScope] = useS<Scope>("mainApp");
  const [localSearchQuery, setLocalSearchQuery] = useS("");
  const [recordingId, setRecordingId] = useS<string | null>(null);
  const listSize = useSizeOf<HTMLDivElement>();
  const listHeight = listSize.size?.height;
  const { listResizing, setListResizing } = useHeightResize(listHeight);

  useEff(() => {
    if (!recordingId) return;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest("[data-shortcut-row]")) {
        setRecordingId(null);
      }
    };
    window.addEventListener("mousedown", handleOutsideClick);
    return () => window.removeEventListener("mousedown", handleOutsideClick);
  }, [recordingId]);

  const global = sc.useShortcutsStore((s) => s.global);
  const mainApp = sc.useShortcutsStore((s) => s.mainApp);
  const miniplayer = sc.useShortcutsStore((s) => s.miniplayer);
  const setMainAppShortcut = sc.useShortcutsStore((s) => s.setMainAppShortcut);
  const setMiniplayerShortcut = sc.useShortcutsStore(
    (s) => s.setMiniplayerShortcut,
  );
  const resetShortcut = sc.useShortcutsStore((s) => s.resetShortcut);
  const resetAll = sc.useShortcutsStore((s) => s.resetAll);
  const restoreAll = sc.useShortcutsStore((s) => s.restoreAll);
  const commitGlobalShortcut = sc.useShortcutsStore(
    (s) => s.commitGlobalShortcut,
  );
  const globalStatus = sc.useShortcutsStore((s) => s.globalStatus);
  const rejectedGlobal = sc.useShortcutsStore((s) => s.rejectedGlobal);
  const clearRejectedGlobal = sc.useShortcutsStore(
    (s) => s.clearRejectedGlobal,
  );
  const volumeStep = sc.useShortcutsStore((s) => s.volumeStep);
  const setVolumeStep = sc.useShortcutsStore((s) => s.setVolumeStep);
  const volumeHoldRepeats = sc.useShortcutsStore((s) => s.volumeHoldRepeats);
  const setVolumeHoldRepeats = sc.useShortcutsStore(
    (s) => s.setVolumeHoldRepeats,
  );

  useEff(() => sc.subscribeToGlobalShortcutStatus(), []);

  useEff(() => {
    if (!rejectedGlobal) return;
    const keys = sc.formatAcceleratorForDisplay(rejectedGlobal.shortcut);
    const messageKey =
      REJECT_KEYS[rejectedGlobal.reason] ?? REJECT_KEYS.invalid;
    toast(tr(messageKey, { shortcut: keys }), "error");
    clearRejectedGlobal();
  }, [rejectedGlobal, clearRejectedGlobal, tr, toast]);

  const handleConfirmResetAll = useCb(() => {
    const { global, mainApp, miniplayer } = sc.useShortcutsStore.getState();
    const previous = { global, mainApp, miniplayer };
    resetAll();
    toast(tr("settings.shortcuts.reset_all_done"), "info", {
      action: {
        label: tr("common.undo"),
        onClick: () => restoreAll(previous),
      },
    });
  }, [resetAll, restoreAll, toast, tr]);

  const actionText = useMem<Record<string, RowText>>(
    () =>
      Object.fromEntries(
        Object.entries(ACTION_KEYS).map(([action, [titleKey, descKey]]) => [
          action,
          { title: tr(titleKey), desc: tr(descKey) },
        ]),
      ),
    [tr],
  );

  const scopeLabels = useMem<Record<Scope, string>>(
    () => ({
      global: tr("settings.shortcuts.scope_global"),
      mainApp: tr("settings.shortcuts.scope_main_app"),
      miniplayer: tr("settings.shortcuts.scope_overlay"),
    }),
    [tr],
  );

  const allItems = useActionRows({
    global,
    mainApp,
    miniplayer,
    globalStatus,
    labels: actionText,
    commitGlobalShortcut,
    setMainAppShortcut,
    setMiniplayerShortcut,
    resetShortcut,
  });

  const effectiveQuery = (localSearchQuery || externalQuery || "").trim();
  const isSearching = Boolean(effectiveQuery);

  const filteredItems = useMem(() => {
    if (!isSearching) {
      return allItems.filter((item) => item.scope === activeScope);
    }
    const needle = effectiveQuery.toLowerCase();
    return allItems.filter((item) =>
      rowMatchesQuery(item, needle, scopeLabels),
    );
  }, [allItems, isSearching, effectiveQuery, activeScope, scopeLabels]);

  const tabs = useMem<ScopeTabInfo[]>(
    () =>
      TAB_DEFS.map((spec) => ({
        value: spec.value,
        label: tr(spec.labelKey),
        count: allItems.filter((item) => item.scope === spec.value).length,
      })),
    [tr, allItems],
  );

  const toggleRecording = (id: string) => {
    setRecordingId((previous) => (previous === id ? null : id));
  };
  const handleRecordingChange = (id: string, recording: boolean) => {
    setRecordingId(recording ? id : null);
  };
  const handleValueChange = (item: KeyRowItem, value: string) => {
    item.onChange(value);
    setRecordingId(null);
  };

  return (
    <div className="flex flex-col">
      <ActionToolbar
        tabs={tabs}
        activeScope={activeScope}
        isSearching={isSearching}
        isRu={isRu}
        searchQuery={localSearchQuery}
        onSearchQueryChange={setLocalSearchQuery}
        onScopeSelect={setActiveScope}
        onResetAll={handleConfirmResetAll}
      />

      <KeyRowList
        items={filteredItems}
        activeScope={activeScope}
        scopeLabels={scopeLabels}
        isSearching={isSearching}
        effectiveQuery={effectiveQuery}
        recordingId={recordingId}
        listHeight={listHeight}
        listResizing={listResizing}
        attachList={listSize.attach}
        onResizeEnd={() => setListResizing(false)}
        onToggleRecording={toggleRecording}
        onRecordingChange={handleRecordingChange}
        onValueChange={handleValueChange}
      />

      {isSearching ? null : (
        <VolumePrefs
          volumeHoldRepeats={volumeHoldRepeats}
          onVolumeHoldRepeatsChange={setVolumeHoldRepeats}
          volumeStep={volumeStep}
          onVolumeStepChange={setVolumeStep}
        />
      )}
    </div>
  );
}

export default ShortcutsTab;
