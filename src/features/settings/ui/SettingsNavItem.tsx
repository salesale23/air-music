import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import {
  SlidingPill,
  SLIDING_PILL_SOFT_SPRING,
} from "@/shared/ui/SlidingPill";
import { RdIcon, type RdIconName } from "@/shared/ui/rd-icons/RdIcon";

/** icon props kept for callers: every settings icon is a bundled rd icon name */
export type SettingsNavIcon = RdIconName;

const ITEM_CLASS =
  "group relative flex w-full shrink-0 cursor-pointer items-center gap-gutter-sm rounded-rd-md border-0 bg-transparent px-gutter-sm py-gutter-xs text-left font-rd-display text-rd-label-lg leading-[18px] transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rd-accent";
// the active row gets the surface-high pill from a SlidingPill that glides
// between rows; the label turns fully opaque slightly late so it stays
// readable while the pill is still on its way over
const ITEM_ACTIVE_CLASS = "text-rd-on-surface delay-75";
const ITEM_IDLE_CLASS =
  "text-rd-on-surface-variant hover:bg-rd-surface-container hover:text-rd-on-surface";
const NAV_PILL_CLASS = "rounded-rd-md bg-rd-surface-high shadow-[0_4px_12px_-8px_rgba(6,5,13,0.35)]";
const ICON_SIZE = 18;

export function NavItem({
  icon,
  label,
  active = false,
  onClick,
  role,
}: {
  icon: SettingsNavIcon;
  label: ReactNode;
  active?: boolean;
  onClick: () => void;
  role?: "tab";
}) {
  return (
    <button
      type="button"
      role={role}
      aria-selected={role ? active : undefined}
      onClick={onClick}
      className={cn(ITEM_CLASS, active ? ITEM_ACTIVE_CLASS : ITEM_IDLE_CLASS)}
    >
      {active ? (
        <SlidingPill
          layoutId="settings-nav-pill"
          className={NAV_PILL_CLASS}
          transition={SLIDING_PILL_SOFT_SPRING}
        />
      ) : null}
      <RdIcon
        name={icon}
        size={ICON_SIZE}
        className="relative shrink-0"
      />
      <span className="relative truncate">{label}</span>
    </button>
  );
}

export function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 px-gutter-sm pt-gutter-sm pb-gutter-xs font-rd-mono text-rd-mono-sm uppercase tracking-widest text-rd-on-surface-variant">
      {children}
    </p>
  );
}
