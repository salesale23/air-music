import { motion as M } from "framer-motion";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import { INTERACTIVE_TEXT_CLASS as INTERACTIVE_TEXT } from "@/shared/ui/stateClasses";
import { EASE as CURVE } from "../lib/motion";
import type { FriendsTab as TabId } from "../model/types";

interface FriendsTabsProps {
  tab: TabId;
  onChange: (tab: TabId) => void;
  friendsTotal: number;
  incomingTotal: number;
}

const COUNT_POP = {
  initial: { scale: 0.7, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  transition: { duration: 0.14, ease: CURVE },
};

const THUMB_SLIDE = {
  duration: 0.2,
  ease: CURVE,
};

const LIST_BOX =
  "relative mt-4 grid grid-cols-2 rounded-[12px] bg-fill-subtle p-[3px]";
const THUMB_BOX =
  "pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc(50%-3px)] rounded-[9px] bg-fill-strong";
const TAB_BASE =
  "relative z-[1] flex h-8 cursor-pointer items-center justify-center gap-2 rounded-[9px] border-0 bg-transparent text-label font-[600] transition-colors duration-150";
const BADGE_BASE =
  "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-[5px] text-[11px] leading-none font-[800] tabular-nums";
const BADGE_ACCENT = "bg-[#FF3B30] text-white dark:bg-[#FF453A]";
const BADGE_PLAIN = "bg-fill-strong text-text-secondary";

function TabCount({ value, accent }: { value: number; accent?: boolean }) {
  if (value <= 0) return null;
  const tone = accent ? BADGE_ACCENT : BADGE_PLAIN;
  return (
    <M.span key={value} {...COUNT_POP} className={cx(BADGE_BASE, tone)}>
      {value}
    </M.span>
  );
}

export function FriendsTabs({
  tab,
  onChange,
  friendsTotal,
  incomingTotal,
}: FriendsTabsProps) {
  const { t: tr } = useTr();
  const items: { id: TabId; label: string; count: number }[] = [
    { id: "friends", label: tr("friends.tab_friends"), count: friendsTotal },
    { id: "requests", label: tr("friends.tab_requests"), count: incomingTotal },
  ];
  const thumbX = tab === "requests" ? "100%" : "0%";
  return (
    <div role="tablist" className={LIST_BOX}>
      <M.span
        aria-hidden
        initial={false}
        animate={{ x: thumbX }}
        transition={THUMB_SLIDE}
        className={THUMB_BOX}
      />
      {items.map((item) => {
        const selected = item.id === tab;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(item.id)}
            className={cx(
              TAB_BASE,
              selected ? "text-text-primary" : INTERACTIVE_TEXT,
            )}
          >
            <span className="relative">{item.label}</span>
            <span className="relative flex">
              <TabCount value={item.count} accent={item.id === "requests"} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
