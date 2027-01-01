import type { LibraryTab } from "../types";
import { useTranslation } from "@/languages";
import {
  SlidingPill,
  SLIDING_PILL_SOFT_SPRING,
} from "@/shared/ui/SlidingPill";

interface LibraryTabsProps {
  activeTab: LibraryTab;
  onChange: (tab: LibraryTab) => void;
}

const LIBRARY_TABS: LibraryTab[] = ["all", "playlists", "albums", "artists"];
const LABEL_KEYS: Record<LibraryTab, string> = {
  all: "library.tab_all",
  playlists: "library.tab_playlists",
  albums: "library.tab_albums",
  artists: "library.tab_artists",
};

// Filter chips: the primary-coloured fill is a SlidingPill that glides from the
// old tab to the new one; the rest are bordered surface pills (both keep the
// same 1px border so heights match). The chosen label turns on-primary a touch
// late (delay-75) so it stays readable while the pill is still travelling.
const LIST_CLASS = "flex flex-wrap items-center gap-gutter-sm";
const CHIP_BASE =
  "relative inline-flex cursor-pointer items-center justify-center rounded-full border px-gutter-md py-gutter-xs font-rd-display text-rd-label-lg transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const ACTIVE_CHIP_CLASS = `${CHIP_BASE} border-transparent text-rd-on-primary delay-75`;
const IDLE_CHIP_CLASS = `${CHIP_BASE} border-rd-outline-variant bg-rd-surface-container text-rd-on-surface hover:bg-rd-surface-high`;
const CHIP_PILL_CLASS = "rounded-full bg-rd-primary";

export default function LibraryTabs({ activeTab, onChange }: LibraryTabsProps) {
  const { t } = useTranslation();
  const labelFor = (tab: LibraryTab) => t(LABEL_KEYS[tab]);

  return (
    <div className={LIST_CLASS} role="tablist">
      {LIBRARY_TABS.map((tab) => {
        const isActive = tab === activeTab;
        return (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab)}
            className={isActive ? ACTIVE_CHIP_CLASS : IDLE_CHIP_CLASS}
          >
            {isActive ? (
              <SlidingPill
                layoutId="library-tab-pill"
                className={CHIP_PILL_CLASS}
                transition={SLIDING_PILL_SOFT_SPRING}
              />
            ) : null}
            <span className="relative">{labelFor(tab)}</span>
          </button>
        );
      })}
    </div>
  );
}
