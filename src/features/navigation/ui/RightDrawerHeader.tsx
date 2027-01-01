import type { ReactNode } from "react";
import { useTranslation } from "@/languages";
import { Tooltip } from "@/shared/ui";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { cn } from "@/shared/lib";
import type { RepeatMode } from "@/features/player";

export interface RightDrawerHeaderProps {
  trackCount: number;
  shuffle: boolean;
  repeat: RepeatMode;
  canClear: boolean;
  onShuffleToggle: () => void;
  onRepeatCycle: () => void;
  onClear: () => void;
  onClose?: () => void;
}

interface QueueActionProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

const ACTION_BASE =
  "inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 transition-[background-color,color,transform] duration-150 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent disabled:cursor-default disabled:opacity-35 disabled:active:scale-100";
// softer than a solid primary dot: raised surface with the accent glyph, like the active queue row
const ACTION_ACTIVE =
  "bg-rd-surface-highest text-rd-accent hover:bg-rd-surface-highest";
const ACTION_IDLE =
  "text-rd-on-surface-variant hover:bg-rd-surface-container hover:text-rd-on-surface disabled:hover:bg-transparent disabled:hover:text-rd-on-surface-variant";
// literal text sizes: cn() (tailwind-merge) does not know the rd text tokens
const TEXT_ACTION_BASE =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-full border-0 bg-transparent px-gutter-sm font-rd-display text-[12px] leading-[16px] font-[500] tracking-[0.2px] transition-[background-color,color,transform] duration-150 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent disabled:cursor-default disabled:opacity-35 disabled:active:scale-100";

function QueueAction({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: QueueActionProps) {
  return (
    <Tooltip content={label} side="bottom" sideOffset={8} disabled={disabled}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={label}
        aria-pressed={active}
        className={cn(ACTION_BASE, active ? ACTION_ACTIVE : ACTION_IDLE)}
      >
        {children}
      </button>
    </Tooltip>
  );
}

export function RightDrawerHeader({
  trackCount,
  shuffle,
  repeat,
  canClear,
  onShuffleToggle,
  onRepeatCycle,
  onClear,
  onClose,
}: RightDrawerHeaderProps) {
  const { t } = useTranslation();
  const shuffleLabel = shuffle
    ? t("player.shuffle_on")
    : t("player.shuffle_off");
  const clearLabel = t("player.clear_queue");
  const closeLabel = t("common.close");

  return (
    // wraps the controls onto a second line only when a long translated title
    // and the labels do not fit on one row (e.g. German "Warteschlange")
    <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-x-gutter-sm gap-y-gutter-xs border-b border-rd-outline-variant px-gutter-lg pb-gutter-sm pt-gutter-lg select-none">
      <div className="flex min-w-0 items-center gap-gutter-sm">
        <span
          aria-hidden="true"
          className="h-[6px] w-[6px] shrink-0 rounded-full bg-rd-accent"
        />
        <div className="flex min-w-0 flex-col">
          <h2 className="m-0 truncate font-rd-display text-rd-headline-md text-rd-on-surface">
            {t("player.queue")}
          </h2>
          <span className="truncate font-rd-mono text-rd-mono-sm text-rd-on-surface-variant">
            {t("common.tracks", { count: trackCount })}
          </span>
        </div>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-gutter-xs">
        <QueueAction
          label={shuffleLabel}
          active={shuffle}
          onClick={onShuffleToggle}
        >
          <RdIcon name="shuffle" size={18} />
        </QueueAction>
        <QueueAction
          label={t("player.repeat_" + repeat)}
          active={repeat !== "off"}
          onClick={onRepeatCycle}
        >
          <RdIcon name={repeat === "one" ? "repeat_one" : "repeat"} size={18} />
        </QueueAction>
        <Tooltip
          content={clearLabel}
          side="bottom"
          sideOffset={8}
          disabled={!canClear}
        >
          <button
            type="button"
            onClick={onClear}
            disabled={!canClear}
            className={cn(TEXT_ACTION_BASE, ACTION_IDLE)}
          >
            {clearLabel}
          </button>
        </Tooltip>
        {onClose && (
          <Tooltip content={closeLabel} side="bottom" sideOffset={8}>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className={cn(ACTION_BASE, ACTION_IDLE)}
            >
              <RdIcon name="close" size={18} />
            </button>
          </Tooltip>
        )}
      </div>
    </div>
  );
}

export default RightDrawerHeader;
