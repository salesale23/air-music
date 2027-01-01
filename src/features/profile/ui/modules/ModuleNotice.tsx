import type {
  ComponentType,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { cn } from "@/shared/lib";
import { PRESS_TONE_CLASS } from "../edit/Press";
import { MODULE_TEXT_STACK_CLASS } from "./ModuleCard";

type IconComponent = ComponentType<{ size?: number; className?: string }>;

// a press on a button inside a card would otherwise start dragging the card in the editor
const stopDrag = (event: ReactPointerEvent) => event.stopPropagation();

const TILE_CLASS =
  "flex size-12 shrink-0 items-center justify-center rounded-control";
const TILE_MUTED_CLASS = "bg-fill text-text-tertiary";
const TILE_LIVE_CLASS = "bg-fill-hover text-text-secondary";
const NOTICE_TITLE_CLASS = "text-label font-[600] text-text-primary";
const NOTICE_HINT_CLASS = "text-caption text-text-tertiary";
const BUTTON_CLASS =
  "flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-control border-0 px-3 text-body font-[500] transition-colors duration-150 active:scale-[0.97] disabled:cursor-default disabled:opacity-60";

export interface ModuleNoticeProps {
  icon: IconComponent;
  /** dimmer icon tile for a card whose data could not be read */
  muted?: boolean;
  title: string;
  hint: string;
  action?: ReactNode;
  className?: string;
  /** the icon only repeats the state already given in words */
  decorativeIcon?: boolean;
}

/**
 * A profile module standing in for content it cannot show: the module's icon in a rounded tile,
 * a line saying why it is empty or unavailable, a hint, and an optional action at the end.
 */
export function ModuleNotice({
  icon: Icon,
  muted = false,
  title,
  hint,
  action,
  className,
  decorativeIcon = false,
}: ModuleNoticeProps) {
  const label = decorativeIcon ? true : undefined;

  return (
    <div className={cn("flex min-w-0 items-center gap-3", className)}>
      <span
        aria-hidden={label}
        className={cn(TILE_CLASS, muted ? TILE_MUTED_CLASS : TILE_LIVE_CLASS)}
      >
        <Icon size={22} />
      </span>
      <div className={MODULE_TEXT_STACK_CLASS}>
        <span className={NOTICE_TITLE_CLASS}>{title}</span>
        <span className={NOTICE_HINT_CLASS}>{hint}</span>
      </div>
      {action}
    </div>
  );
}

export interface ModuleNoticeButtonProps {
  primary?: boolean;
  disabled?: boolean;
  onClick: () => void | Promise<void>;
  children: ReactNode;
}

/** the pill button that sits at the end of a notice row (retry, or fill this card) */
export function ModuleNoticeButton({
  primary = false,
  disabled = false,
  onClick,
  children,
}: ModuleNoticeButtonProps) {
  const tone = primary ? PRESS_TONE_CLASS.primary : PRESS_TONE_CLASS.plain;

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={stopDrag}
      onClick={onClick}
      className={cn(BUTTON_CLASS, tone)}
    >
      {children}
    </button>
  );
}
