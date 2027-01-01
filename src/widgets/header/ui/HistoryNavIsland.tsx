import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { useHistoryNavigation } from "../lib/useHistoryNavigation";

// circular history buttons from the redesign's "history and search" row.
const NAV_BUTTON_CLASS =
  "inline-flex h-9 w-9 items-center justify-center rounded-full border border-rd-outline-variant bg-rd-surface-container text-rd-on-surface-variant transition-colors duration-150 hover:bg-rd-surface-high hover:text-rd-on-surface active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent disabled:cursor-default disabled:pointer-events-none disabled:opacity-40";
const BUTTON_TYPE = "button";
const ICON_SIZE = 18;
const ISLAND_CLASS = "flex items-center gap-gutter-xs shrink-0";
const NO_TOOLTIP = "true";
const BACK_LABEL_KEY = "common.back";
const FORWARD_LABEL_KEY = "common.forward";

export interface HistoryNavIslandProps {
  className?: string;
}

export function HistoryNavIsland({ className }: HistoryNavIslandProps) {
  const { t } = useTranslation();
  const { canGoBack, canGoForward, goBack, goForward } = useHistoryNavigation();

  const controls = [
    {
      key: BACK_LABEL_KEY,
      label: t(BACK_LABEL_KEY),
      onClick: goBack,
      disabled: !canGoBack,
      icon: <RdIcon name="chevron_left" size={ICON_SIZE} />,
    },
    {
      key: FORWARD_LABEL_KEY,
      label: t(FORWARD_LABEL_KEY),
      onClick: goForward,
      disabled: !canGoForward,
      icon: <RdIcon name="chevron_right" size={ICON_SIZE} />,
    },
  ];

  return (
    <div
      data-no-window-drag
      data-no-tooltip={NO_TOOLTIP}
      className={cn(ISLAND_CLASS, className)}
    >
      {controls.map(({ key, label, onClick, disabled, icon }) => (
        <button
          key={key}
          type={BUTTON_TYPE}
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
          className={NAV_BUTTON_CLASS}
        >
          {icon}
        </button>
      ))}
    </div>
  );
}
