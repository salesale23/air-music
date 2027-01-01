import { useScrollFade } from "@/shared/hooks";
import TextInput from "@/shared/ui/TextInput";
import { RdIcon, type RdIconName } from "@/shared/ui/rd-icons/RdIcon";
import { INTERACTIVE_TEXT_CLASS } from "@/shared/ui/stateClasses";
import { useTranslation } from "@/languages";
import { SettingsUserFooter } from "./SettingsUserFooter";
import { NavItem, GroupLabel } from "./SettingsNavItem";

export type SettingsNavIcon = RdIconName;

interface SettingsSidebarProps<T extends string> {
  groups: { labelKey: string; ids: T[] }[];
  activeTab: T;
  onSelect: (id: T) => void;
  labels: Record<T, string>;
  icons: Record<T, SettingsNavIcon>;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onClose: () => void;
}

const SEARCH_ICON_SIZE = 16;
const CLEAR_ICON_SIZE = 16;
const FAQ_HASH = "#/help/faq";
const SUPPORT_HASH = "#/help";
const DOCS_ICON: SettingsNavIcon = "info";
const SUPPORT_ICON: SettingsNavIcon = "help";
// The settings panel has one fixed height, so the aside simply stretches to it;
// its own nav list scrolls inside if the window is short.
const ASIDE_CLASS =
  "flex min-h-0 w-[280px] shrink-0 flex-col border-r border-rd-outline-variant bg-rd-surface-lowest font-rd-display";
const SEARCH_WRAP_CLASS = "shrink-0 px-gutter-md pt-gutter-md pb-gutter-sm";
// rd look for the shared text field: surface-container pill, Inter text, accent focus border
const SEARCH_FIELD_CLASS =
  "!h-[38px] !gap-gutter-sm !rounded-rd-md !border-rd-outline-variant !bg-rd-surface-container !px-gutter-sm !text-rd-body-md focus-within:!border-rd-accent";
const CLEAR_BUTTON_CLASS = `flex cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-rd-on-surface-variant transition-colors hover:text-rd-on-surface ${INTERACTIVE_TEXT_CLASS}`;
const NAV_CLASS =
  "flex min-h-0 flex-1 flex-col gap-gutter-sm overflow-y-auto px-gutter-md pb-gutter-md";
const GROUP_CLASS = "flex shrink-0 flex-col gap-gutter-xs";

/** the help docs are standalone in-app pages, so the modal closes before the hash changes */
function closeThenOpen(hash: string, onClose: () => void): void {
  onClose();
  window.location.hash = hash;
}

export function SettingsSidebar<T extends string>({
  groups,
  activeTab,
  onSelect,
  labels,
  icons,
  searchQuery,
  onSearchChange,
  onClose,
}: SettingsSidebarProps<T>) {
  const { t } = useTranslation();
  const { attach, onScroll, style } = useScrollFade<HTMLElement>();

  return (
    <aside className={ASIDE_CLASS}>
      <div className={SEARCH_WRAP_CLASS}>
        <TextInput
          size="sm"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={t("settings.search_placeholder")}
          aria-label={t("settings.search_placeholder")}
          className={SEARCH_FIELD_CLASS}
          icon={
            <RdIcon
              name="search"
              size={SEARCH_ICON_SIZE}
              className="text-rd-on-surface-variant"
            />
          }
          rightSlot={
            searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label={t("track_search.clear")}
                className={CLEAR_BUTTON_CLASS}
              >
                <RdIcon name="close" size={CLEAR_ICON_SIZE} />
              </button>
            ) : null
          }
        />
      </div>

      <nav
        ref={attach}
        onScroll={onScroll}
        style={style}
        role="tablist"
        aria-label={t("settings.title")}
        className={NAV_CLASS}
      >
        {groups.length === 0 ? (
          <p className="m-0 px-gutter-sm py-gutter-xs font-rd-display text-rd-body-md text-rd-on-surface-variant">
            {t("search.no_results")}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.labelKey} className={GROUP_CLASS}>
              <GroupLabel>{t(`settings.groups.${group.labelKey}`)}</GroupLabel>
              {group.ids.map((id) => (
                <NavItem
                  key={id}
                  role="tab"
                  icon={icons[id]}
                  label={labels[id]}
                  active={id === activeTab}
                  onClick={() => onSelect(id)}
                />
              ))}
            </div>
          ))
        )}

        <div className={GROUP_CLASS}>
          <GroupLabel>{t("settings.groups.help")}</GroupLabel>
          <NavItem
            icon={DOCS_ICON}
            label={t("settings.docs")}
            onClick={() => closeThenOpen(FAQ_HASH, onClose)}
          />
          <NavItem
            icon={SUPPORT_ICON}
            label={t("settings.support")}
            onClick={() => closeThenOpen(SUPPORT_HASH, onClose)}
          />
        </div>
      </nav>

      <SettingsUserFooter onClose={onClose} />
    </aside>
  );
}
