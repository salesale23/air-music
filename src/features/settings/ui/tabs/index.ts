// Settings dialog tabs, kept in dialog order, plus the help document lookup.
import { AccountTab } from "./AccountTab";
import { PlaybackTab } from "./PlaybackTab";
import { FilteringTab } from "./FilteringTab";
import { ShortcutsTab } from "./ShortcutsTab";
import { AppearanceTab } from "./AppearanceTab";
import { StorageTab } from "./StorageTab";
import { AboutTab } from "./AboutTab";
import { OverlayTab } from "./OverlayTab";
import { DiscordTab } from "./DiscordTab";
import { YoutubeTab } from "./YoutubeTab";
import { HelpTab } from "./HelpTab";
import { helpDocById, HELP_DOCS, type HelpDocId } from "./helpDocs";

export {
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
  helpDocById,
  HELP_DOCS,
};
export type { HelpDocId };
