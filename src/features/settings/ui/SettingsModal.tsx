import {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import { useOverlaySettingsStore } from "@/features/overlay";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import Dialog from "@/shared/ui/Dialog";
import { RdIcon, type RdIconName } from "@/shared/ui/rd-icons/RdIcon";
import { useScrollFade } from "@/shared/hooks";
import { useTranslation, getTranslationsForAllLocales } from "@/languages";
import { useModalStore } from "@/features/library";
import { useAuthStore } from "@/features/auth";
import {
  AccountTab,
  PlaybackTab,
  FilteringTab,
  ShortcutsTab,
  AppearanceTab,
  StorageTab,
  AboutTab,
  OverlayTab,
  DiscordTab,
  YoutubeTab,
  HelpTab,
} from "./tabs";
import { SettingsSidebar } from "./SettingsSidebar";

type Translate = (key: string) => string;

type TabId =
  | "Account"
  | "Playback"
  | "Filtering"
  | "Shortcuts"
  | "Overlay"
  | "Discord"
  | "Youtube"
  | "Appearance"
  | "Storage"
  | "About"
  | "Help";

type TabGroupKey =
  "account" | "player" | "interface" | "integrations" | "application";

interface TabMeta {
  labelKey: string;
  /** key searched instead of the visible label when the two differ (Appearance is found by its theme title) */
  searchLabelKey?: string;
  descKey: string;
}

interface SettingItem {
  tabId: TabId;
  titleKey: string;
  descKey?: string;
}

interface TabGroup {
  labelKey: TabGroupKey;
  ids: TabId[];
}

interface TabContext {
  searchQuery: string;
  onClose: () => void;
}

interface ClickStreak {
  count: number;
  at: number;
}

// Bundled rd icons, the same ones the settings mockup uses beside each section.
const TAB_ICONS: Record<TabId, RdIconName> = {
  Account: "person",
  Playback: "play_circle",
  Filtering: "filter_list",
  Shortcuts: "keyboard",
  Overlay: "picture_in_picture_alt",
  Discord: "sports_esports",
  Youtube: "smart_display",
  Appearance: "palette",
  Storage: "database",
  About: "info",
  Help: "help",
};

const TAB_TEXT_KEYS: Record<TabId, TabMeta> = {
  Account: {
    labelKey: "settings.tabs.account",
    descKey: "settings.account.description",
  },
  Playback: {
    labelKey: "settings.tabs.playback",
    descKey: "settings.playback.description",
  },
  Filtering: {
    labelKey: "settings.tabs.filtering",
    descKey: "settings.filtering.description",
  },
  Shortcuts: {
    labelKey: "settings.tabs.shortcuts",
    descKey: "settings.shortcuts.description",
  },
  Overlay: {
    labelKey: "settings.tabs.overlay",
    descKey: "settings.overlay.description",
  },
  Discord: {
    labelKey: "settings.tabs.discord",
    descKey: "settings.discord.description",
  },
  Youtube: {
    labelKey: "settings.tabs.youtube",
    descKey: "settings.youtube.description",
  },
  Appearance: {
    labelKey: "settings.tabs.appearance",
    searchLabelKey: "settings.theme.title",
    descKey: "settings.theme.description",
  },
  Storage: {
    labelKey: "settings.tabs.storage",
    descKey: "settings.storage.description",
  },
  About: { labelKey: "settings.tabs.about", descKey: "settings.about.tagline" },
  Help: { labelKey: "settings.help.title", descKey: "settings.help.subtitle" },
};

/** every tab, in the same order as the wording table above */
const TAB_IDS = Object.keys(TAB_TEXT_KEYS) as TabId[];

const TAB_GROUPS: TabGroup[] = [
  { labelKey: "account", ids: ["Account"] },
  { labelKey: "player", ids: ["Playback", "Filtering", "Shortcuts"] },
  { labelKey: "interface", ids: ["Appearance", "Overlay"] },
  { labelKey: "integrations", ids: ["Youtube", "Discord"] },
  { labelKey: "application", ids: ["Storage", "About", "Help"] },
];

/** sidebar order, used to pick which tab opens when the current one stops matching a search */
const TAB_ORDER = TAB_GROUPS.flatMap((group) => group.ids);

function settingItem(
  tabId: TabId,
  titleKey: string,
  descKey?: string,
): SettingItem {
  return descKey ? { tabId, titleKey, descKey } : { tabId, titleKey };
}

const SETTING_ITEMS: SettingItem[] = [
  settingItem("Filtering", "settings.ai_detection.title", "settings.ai_detection.description"),
  settingItem("Filtering", "settings.filtering.not_interested.title"),
  settingItem("Filtering", "settings.filtering.hidden_ai.title"),
  settingItem("Filtering", "settings.filtering.ai_artists.title"),
  settingItem("Account", "settings.account.email.title"),
  settingItem("Account", "settings.account.password.title"),
  settingItem("Account", "settings.account.devices.title"),
  settingItem("Appearance", "settings.sidebar.title"),
  settingItem(
    "Appearance",
    "settings.sidebar.show_cached.title",
    "settings.sidebar.show_cached.description",
  ),
  settingItem(
    "Appearance",
    "settings.sidebar.show_local.title",
    "settings.sidebar.show_local.description",
  ),
  settingItem(
    "Appearance",
    "settings.sidebar.pinned_only.title",
    "settings.sidebar.pinned_only.description",
  ),
  settingItem("Account", "settings.account.methods.title"),
  settingItem("Account", "settings.account.delete.title"),
  // Playback
  settingItem(
    "Playback",
    "settings.autoplay_similar.title",
    "settings.autoplay_similar.description",
  ),
  settingItem(
    "Playback",
    "settings.track_double_click.title",
    "settings.track_double_click.description",
  ),
  settingItem(
    "Playback",
    "settings.default_playback_context.title",
    "settings.default_playback_context.description",
  ),
  settingItem(
    "Playback",
    "settings.audio.pause_on_device_change.title",
    "settings.audio.pause_on_device_change.description",
  ),
  // Shortcuts
  settingItem(
    "Shortcuts",
    "settings.shortcuts.global_section",
    "settings.shortcuts.global_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.main_app_section",
    "settings.shortcuts.main_app_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.miniplayer_section",
    "settings.shortcuts.miniplayer_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.toggle_overlay",
    "settings.shortcuts.toggle_overlay_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.quick_like_song",
    "settings.shortcuts.quick_like_song_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.play_pause",
    "settings.shortcuts.play_pause_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.next_track",
    "settings.shortcuts.next_track_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.prev_track",
    "settings.shortcuts.prev_track_desc",
  ),
  settingItem(
    "Shortcuts",
    "settings.shortcuts.like_track",
    "settings.shortcuts.like_track_desc",
  ),
  // Overlay
  settingItem(
    "Overlay",
    "settings.overlay.position.title",
    "settings.overlay.position.description",
  ),
  settingItem(
    "Overlay",
    "settings.overlay.show_lyrics.title",
    "settings.overlay.show_lyrics.description",
  ),
  settingItem(
    "Overlay",
    "settings.overlay.auto_show_on_minimize.title",
    "settings.overlay.auto_show_on_minimize.description",
  ),
  settingItem(
    "Overlay",
    "settings.overlay.always_on_top.title",
    "settings.overlay.always_on_top.description",
  ),
  // Discord
  settingItem(
    "Discord",
    "settings.discord.enable.title",
    "settings.discord.enable.description",
  ),
  settingItem(
    "Discord",
    "settings.discord.show_timeline.title",
    "settings.discord.show_timeline.description",
  ),
  settingItem(
    "Discord",
    "settings.discord.show_artwork.title",
    "settings.discord.show_artwork.description",
  ),
  settingItem(
    "Discord",
    "settings.discord.show_artist_image.title",
    "settings.discord.show_artist_image.description",
  ),
  settingItem(
    "Discord",
    "settings.discord.show_paused.title",
    "settings.discord.show_paused.description",
  ),
  settingItem(
    "Discord",
    "settings.discord.show_button.title",
    "settings.discord.show_button.description",
  ),
  settingItem(
    "Discord",
    "settings.discord.show_download_button.title",
    "settings.discord.show_download_button.description",
  ),
  settingItem(
    "Youtube",
    "settings.youtube.account_playback.title",
    "settings.youtube.account_playback.description",
  ),
  settingItem(
    "Youtube",
    "settings.youtube.prompt_sign_in.title",
    "settings.youtube.prompt_sign_in.description",
  ),
  settingItem(
    "Youtube",
    "settings.youtube.sync_library.title",
    "settings.youtube.sync_library.description",
  ),
  settingItem(
    "Youtube",
    "settings.youtube.sign_out_with_air.title",
    "settings.youtube.sign_out_with_air.description",
  ),
  // Appearance
  settingItem(
    "Appearance",
    "settings.language.label",
    "settings.language.description",
  ),
  settingItem(
    "Appearance",
    "settings.theme.title",
    "settings.theme.description",
  ),
  settingItem(
    "Appearance",
    "settings.launch_at_startup.title",
    "settings.launch_at_startup.description",
  ),
  settingItem(
    "Appearance",
    "settings.low_quality_mode.title",
    "settings.low_quality_mode.description",
  ),
  // Storage
  settingItem(
    "Storage",
    "settings.storage.title",
    "settings.storage.description",
  ),
  settingItem("Storage", "settings.storage.usage_title"),
  settingItem(
    "Storage",
    "settings.storage.open_folder",
    "settings.storage.open_folder_description",
  ),
  settingItem(
    "Storage",
    "settings.storage.sign_out_choice",
    "settings.storage.sign_out_choice_ask",
  ),
  settingItem("Storage", "settings.storage.downloads_title"),
  settingItem("Storage", "settings.storage.categories.liked"),
  settingItem("Storage", "settings.storage.categories.local"),
  settingItem("Storage", "settings.storage.categories.shared"),
  settingItem("Storage", "settings.storage.downloads_limit"),
  settingItem(
    "Storage",
    "settings.storage.cache_row_title",
    "settings.storage.cache_row_desc",
  ),
  settingItem("Storage", "settings.storage.cache_limit"),
  settingItem(
    "Storage",
    "settings.storage.cached_in_library",
    "settings.storage.cached_in_library_desc",
  ),
  // About
  settingItem("About", "settings.about.air", "common.app.version"),
  settingItem("About", "settings.notifications.test_button"),
];

const MASCOT_CLICKS = 5;
const MASCOT_CLICK_GAP_MS = 600;

// Redesign shell (rd tokens): one rounded panel with the same height for every
// section (720px, shrinking with the window down to 88vh on short displays), a
// surface-lowest sidebar on the left and the surface-low page on the right.
// Only the page body scrolls; the sidebar and the section header stay put.
const MODAL_CLASS =
  "p-0 !h-[min(720px,88vh)] !w-[min(960px,calc(100vw-32px))] !flex-row overflow-hidden !rounded-rd-xl !border !border-rd-outline-variant !bg-rd-surface-low !font-rd-display !shadow-[0_32px_90px_rgba(6,5,13,0.45)] !backdrop-blur-none !backdrop-saturate-100";
const MODAL_MAX_HEIGHT = "88vh";
const BACKDROP_CLASS = "!bg-[#06050D]/65";
const PAGE_CLASS =
  "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-rd-surface-low font-rd-display";
const HEADER_CLASS =
  "flex shrink-0 items-start justify-between gap-gutter-md px-gutter-lg pt-gutter-lg pb-gutter-md";
const EYEBROW_CLASS =
  "mb-gutter-xs flex min-w-0 items-center gap-gutter-xs font-rd-mono text-rd-mono-sm uppercase tracking-widest text-rd-accent";
const EYEBROW_DOT_CLASS = "h-[6px] w-[6px] shrink-0 rounded-full bg-rd-accent";
const TITLE_CLASS =
  "m-0 font-rd-display text-rd-headline-md text-rd-on-surface";
const DESCRIPTION_CLASS =
  "m-0 mt-[2px] font-rd-display text-rd-body-md text-rd-on-surface-variant";
const CLOSE_BUTTON_CLASS =
  "inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-rd-on-surface-variant transition-[color,background-color,rotate] duration-300 ease-rd-enter hover:rotate-90 hover:bg-rd-surface-container hover:text-rd-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const CLOSE_ICON_SIZE = 18;
// overflow-x-hidden keeps the sliding tab page from flashing a horizontal scrollbar
const SCROLL_BODY_CLASS = "min-h-0 flex-1 overflow-y-auto overflow-x-hidden";
const PAGE_INNER_CLASS =
  "flex min-h-full w-full flex-col px-gutter-lg pb-gutter-lg font-rd-display";
const TAB_STAGE_CLASS = "flex-1 flex flex-col";
// Tabs slide like pages of a book: moving down the sidebar sends the old page
// out to the left and brings the new one in from the right (and the reverse
// when moving up). custom carries the direction (+1 forward, -1 back).
const TAB_SHIFT_PX = 32;
const TAB_EASE_ENTER: [number, number, number, number] = [0.22, 1, 0.36, 1];
const TAB_EASE_EXIT: [number, number, number, number] = [0.4, 0, 1, 1];
const TAB_VARIANTS: Variants = {
  enter: (direction: number) => ({ opacity: 0, x: direction * TAB_SHIFT_PX }),
  center: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.28, ease: TAB_EASE_ENTER },
  },
  exit: (direction: number) => ({
    opacity: 0,
    x: direction * -TAB_SHIFT_PX * 0.6,
    transition: { duration: 0.14, ease: TAB_EASE_EXIT },
  }),
};
const HEADER_SHIFT_PX = 14;

const TAB_CONTENT: Record<TabId, (context: TabContext) => ReactNode> = {
  Account: ({ searchQuery }) => <AccountTab searchQuery={searchQuery} />,
  Playback: ({ searchQuery }) => <PlaybackTab searchQuery={searchQuery} />,
  Filtering: ({ searchQuery }) => <FilteringTab searchQuery={searchQuery} />,
  Shortcuts: ({ searchQuery }) => <ShortcutsTab searchQuery={searchQuery} />,
  Overlay: ({ searchQuery }) => <OverlayTab searchQuery={searchQuery} />,
  Discord: ({ searchQuery }) => <DiscordTab searchQuery={searchQuery} />,
  Youtube: ({ searchQuery }) => <YoutubeTab searchQuery={searchQuery} />,
  Appearance: ({ searchQuery }) => <AppearanceTab searchQuery={searchQuery} />,
  Storage: ({ searchQuery }) => <StorageTab searchQuery={searchQuery} />,
  About: ({ searchQuery }) => <AboutTab searchQuery={searchQuery} />,
  Help: ({ onClose }) => <HelpTab onOpenDoc={onClose} />,
};

/** labels or descriptions for every tab, picked by which key of the wording table is wanted */
function tabText(
  t: Translate,
  field: "labelKey" | "descKey",
): Record<TabId, string> {
  const entries = TAB_IDS.map((id) => [id, t(TAB_TEXT_KEYS[id][field])]);
  return Object.fromEntries(entries) as Record<TabId, string>;
}

/** tabs whose own wording or any listed setting title/description contains the query */
function findMatchingTabs(searchQuery: string): Set<TabId> {
  const needle = searchQuery.toLowerCase().trim();
  const hits = (texts: string[]) =>
    texts.some((text) => text.toLowerCase().includes(needle));
  const matched = new Set<TabId>();

  for (const tabId of TAB_IDS) {
    const meta = TAB_TEXT_KEYS[tabId];
    const texts = [
      ...getTranslationsForAllLocales(meta.searchLabelKey ?? meta.labelKey),
      ...getTranslationsForAllLocales(meta.descKey),
    ];
    if (hits(texts)) matched.add(tabId);
  }

  for (const item of SETTING_ITEMS) {
    const texts = [
      ...getTranslationsForAllLocales(item.titleKey),
      ...(item.descKey ? getTranslationsForAllLocales(item.descKey) : []),
    ];
    if (hits(texts)) matched.add(item.tabId);
  }

  return matched;
}

/** keeps the group shells but drops tabs that do not match, hiding groups left with nothing */
function groupsMatching(matched: Set<TabId> | null): TabGroup[] {
  if (!matched) return TAB_GROUPS;
  const groups: TabGroup[] = [];
  for (const group of TAB_GROUPS) {
    const ids = group.ids.filter((id) => matched.has(id));
    if (ids.length > 0) groups.push({ ...group, ids });
  }
  return groups;
}

/** advances the Overlay tab click streak; true on the click that completes the easter egg */
function noteOverlayClick(streak: ClickStreak, now: number): boolean {
  streak.count = now - streak.at < MASCOT_CLICK_GAP_MS ? streak.count + 1 : 1;
  streak.at = now;
  if (streak.count < MASCOT_CLICKS) return false;
  streak.count = 0;
  return true;
}

export default function SettingsModal() {
  const { t } = useTranslation();
  const open = useModalStore((state) => state.settingsOpen);
  const close = useModalStore((state) => state.closeSettings);
  const signedIn = useAuthStore((state) => state.status === "authenticated");
  const requestedTab = useModalStore((state) => state.settingsTab);
  const [activeTab, setActiveTab] = useState<TabId>(
    signedIn ? "Account" : "Playback",
  );
  const [searchQuery, setSearchQuery] = useState("");
  // the easter egg: five quick clicks on the overlay tab reveal the pixel mascot's switch
  const overlayClicks = useRef<ClickStreak>({ count: 0, at: 0 });
  // the scrolling page body; with one fixed panel height a new section always starts at the top
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  // sidebar position of the open tab, remembered to slide pages in the right direction
  const tabIndex = TAB_ORDER.indexOf(activeTab);
  const previousTabIndex = useRef(tabIndex);
  const tabDirection = tabIndex >= previousTabIndex.current ? 1 : -1;
  useEffect(() => {
    previousTabIndex.current = tabIndex;
  }, [tabIndex]);

  useEffect(() => {
    if (!requestedTab) return;
    if ((TAB_IDS as string[]).includes(requestedTab)) {
      setActiveTab(requestedTab as TabId);
    }
  }, [requestedTab]);

  // every section shares the same panel height, so the previous section's scroll
  // offset would otherwise carry over to the next one; each section starts at the top
  useEffect(() => {
    if (scrollBodyRef.current) scrollBodyRef.current.scrollTop = 0;
  }, [activeTab]);

  const handleClose = () => {
    setSearchQuery("");
    close();
  };

  const selectTab = (id: TabId) => {
    setActiveTab(id);
    const streak = overlayClicks.current;
    if (id !== "Overlay") {
      streak.count = 0;
      return;
    }
    if (noteOverlayClick(streak, Date.now())) {
      useOverlaySettingsStore.getState().unlockMascot();
    }
  };

  const tabLabels = tabText(t, "labelKey");
  const tabDescriptions = tabText(t, "descKey");
  const activeGroup = TAB_GROUPS.find((group) => group.ids.includes(activeTab));
  const activeGroupLabel = t(
    `settings.groups.${activeGroup?.labelKey ?? "interface"}`,
  );

  const matchingTabIds = useMemo(
    () => (searchQuery.trim() ? findMatchingTabs(searchQuery) : null),
    [searchQuery],
  );

  const filteredGroups = useMemo(
    () => groupsMatching(matchingTabIds),
    [matchingTabIds],
  );

  useEffect(() => {
    if (!searchQuery.trim()) return;
    if (!matchingTabIds || matchingTabIds.size === 0) return;
    if (matchingTabIds.has(activeTab)) return;
    const firstMatch = TAB_ORDER.find((id) => matchingTabIds.has(id));
    if (firstMatch) setActiveTab(firstMatch);
  }, [searchQuery, matchingTabIds, activeTab]);

  const {
    attach: attachContentFade,
    onScroll: onContentScroll,
    style: contentFadeStyle,
  } = useScrollFade<HTMLDivElement>();

  const attachScrollBody = useCallback(
    (node: HTMLDivElement | null) => {
      scrollBodyRef.current = node;
      attachContentFade(node);
    },
    [attachContentFade],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next ? handleClose() : undefined)}
      maxWidth={960}
      maxHeight={MODAL_MAX_HEIGHT}
      className={MODAL_CLASS}
      backdropClassName={BACKDROP_CLASS}
    >
      <SettingsSidebar
        groups={filteredGroups}
        activeTab={activeTab}
        onSelect={selectTab}
        labels={tabLabels}
        icons={TAB_ICONS}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onClose={handleClose}
      />

      {/* the sidebar sits on the lowest surface, the page on the low surface beside it */}
      <div className={PAGE_CLASS}>
        <div className={HEADER_CLASS}>
          <motion.div
            key={activeTab}
            initial={{ opacity: 0, x: tabDirection * HEADER_SHIFT_PX }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, ease: TAB_EASE_ENTER }}
            className="min-w-0 flex-1"
          >
            <div className={EYEBROW_CLASS}>
              <span aria-hidden className={EYEBROW_DOT_CLASS} />
              <span className="truncate">
                {t("settings.title")} · {activeGroupLabel}
              </span>
            </div>
            <h2 className={TITLE_CLASS}>{tabLabels[activeTab]}</h2>
            <p className={DESCRIPTION_CLASS}>
              {tabDescriptions[activeTab]}
            </p>
          </motion.div>
          <button
            type="button"
            aria-label={t("common.close")}
            onClick={handleClose}
            className={CLOSE_BUTTON_CLASS}
          >
            <RdIcon name="close" size={CLOSE_ICON_SIZE} />
          </button>
        </div>

        <div
          ref={attachScrollBody}
          onScroll={onContentScroll}
          style={contentFadeStyle}
          className={SCROLL_BODY_CLASS}
        >
          <div className={PAGE_INNER_CLASS}>
            <AnimatePresence
              mode="wait"
              initial={false}
              custom={tabDirection}
            >
              <motion.div
                key={activeTab}
                custom={tabDirection}
                variants={TAB_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                className={TAB_STAGE_CLASS}
              >
                {TAB_CONTENT[activeTab]({ searchQuery, onClose: handleClose })}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
