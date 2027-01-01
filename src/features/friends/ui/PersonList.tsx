import {
  useEffect as useEff,
  useMemo as useMem,
  useState as useS,
  type ReactNode as Node,
  type UIEvent as DomScrollEvent,
} from "react";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import IconSearch from "~icons/ph/magnifying-glass-bold";
import IconUsers from "~icons/ph/users-bold";
import { useTranslation as useTr } from "@/languages";
import { cn as cx } from "@/shared/lib";
import { useEdgeFade as useScrollEdges } from "../hooks/useEdgeFade";
import { FADE_MOTION as FADE_IN } from "../lib/motion";
import { matchesQuery as personMatches } from "../lib/format";
import type { FriendPerson as Person } from "../model/types";

export type LoadStatus = "loading" | "ready" | "failed";

const LOAD_AHEAD_PX = 120;
const SKELETON_SLOTS = Array.from({ length: 4 }, (_, index) => index);

const EMPTY_BOX =
  "mt-[18px] flex h-[190px] flex-col items-center justify-center gap-1.5 rounded-[14px] bg-fill-subtle px-9 text-center";
const EMPTY_ICON_BOX =
  "mb-1.5 flex size-11 items-center justify-center rounded-[14px] bg-fill text-text-secondary";
const EMPTY_TITLE = "text-title font-[600] text-text-primary";
const EMPTY_TEXT = "text-body leading-[1.4] font-[500] text-text-tertiary";
const SKELETON_ROW = "flex h-14 items-center gap-3";
const SKELETON_AVATAR = "size-10 animate-pulse rounded-item bg-fill";
const SKELETON_LINES = "flex flex-1 flex-col gap-1.5";
const SKELETON_LONG = "h-3.5 w-[40%] animate-pulse rounded bg-fill";
const SKELETON_SHORT = "h-3 w-[28%] animate-pulse rounded bg-fill-subtle";
const SKELETON_SEARCH = "mt-3 h-[38px] animate-pulse rounded-[12px] bg-fill";
const SKELETON_LIST = "mt-2.5 flex flex-col gap-0.5";
const SKELETON_WRAP = "flex flex-col";
const FAILED_BOX =
  "mt-[18px] flex h-[190px] flex-col items-center justify-center gap-3 rounded-[14px] bg-fill-subtle text-center";
const FAILED_LABEL = "text-label font-[600] text-text-secondary";
const RETRY_BUTTON =
  "inline-flex h-8 cursor-pointer items-center rounded-full border-0 bg-fill px-3 text-label font-[600] text-text-primary transition-colors duration-150 hover:bg-fill-strong";
const SEARCH_BOX =
  "mt-3 flex h-[38px] items-center gap-2.5 rounded-[12px] bg-fill px-3 text-text-tertiary";
const SEARCH_INPUT =
  "min-w-0 flex-1 border-0 bg-transparent p-0 text-label font-[500] text-text-primary outline-none placeholder:text-text-tertiary";
const SHRINK_ZERO = "shrink-0";
const SCROLL_BOX = "mt-2.5 -mx-2 -mb-2 max-h-[372px] overflow-y-auto";
const LIST_BOX = "relative flex flex-col gap-0.5";
const NO_MATCH = "py-10 text-center text-label font-[500] text-text-tertiary";

export function EmptyState({
  icon,
  title,
  text,
}: {
  icon?: Node;
  title: string;
  text: string;
}) {
  return (
    <M.div {...FADE_IN} className={EMPTY_BOX}>
      <div className={EMPTY_ICON_BOX}>
        {icon ?? <IconUsers width={22} height={22} />}
      </div>
      <b className={EMPTY_TITLE}>{title}</b>
      <span className={EMPTY_TEXT}>{text}</span>
    </M.div>
  );
}

function SkeletonLine() {
  return (
    <div className={SKELETON_ROW}>
      <div className={SKELETON_AVATAR} />
      <div className={SKELETON_LINES}>
        <div className={SKELETON_LONG} />
        <div className={SKELETON_SHORT} />
      </div>
    </div>
  );
}

export function SkeletonRows({ withSearch = false }: { withSearch?: boolean }) {
  return (
    <div className={SKELETON_WRAP} aria-hidden>
      {withSearch ? <div className={SKELETON_SEARCH} /> : null}
      <div className={SKELETON_LIST}>
        {SKELETON_SLOTS.map((slot) => (
          <SkeletonLine key={slot} />
        ))}
      </div>
    </div>
  );
}

export function FailedState({ onRetry }: { onRetry: () => void }) {
  const { t: tr } = useTr();
  return (
    <M.div {...FADE_IN} className={FAILED_BOX}>
      <span className={FAILED_LABEL}>{tr("friends.load_failed")}</span>
      <button type="button" onClick={onRetry} className={RETRY_BUTTON}>
        {tr("friends.retry")}
      </button>
    </M.div>
  );
}

function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
}) {
  return (
    <label className={SEARCH_BOX}>
      <IconSearch width={15} height={15} className={SHRINK_ZERO} />
      <input
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        className={SEARCH_INPUT}
      />
    </label>
  );
}

interface PersonListProps<T> {
  items: T[];
  personOf: (item: T) => Person;
  renderRow: (item: T) => Node;
  status: LoadStatus;
  hasMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
  emptyTitle: string;
  emptyText: string;
}

export function PersonList<T>({
  items,
  personOf,
  renderRow,
  status,
  hasMore,
  onLoadMore,
  onRetry,
  emptyTitle,
  emptyText,
}: PersonListProps<T>) {
  const { t: tr } = useTr();
  const [filterText, setFilterText] = useS("");
  const fade = useScrollEdges();
  const shown = useMem(
    () => items.filter((item) => personMatches(personOf(item), filterText)),
    [items, personOf, filterText],
  );
  const filtering = filterText.trim().length > 0;

  // while a search narrows the list, keep pulling pages so matches further down can show up
  useEff(() => {
    if (!filtering || !hasMore || status !== "ready") return;
    onLoadMore();
  }, [filtering, hasMore, status, items.length, onLoadMore]);

  if (status === "loading" && items.length === 0)
    return <SkeletonRows withSearch />;
  if (status === "failed" && items.length === 0) {
    return <FailedState onRetry={onRetry} />;
  }
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} text={emptyText} />;
  }

  const handleScroll = (event: DomScrollEvent<HTMLDivElement>) => {
    fade.onScroll();
    const box = event.currentTarget;
    const remaining = box.scrollHeight - box.scrollTop - box.clientHeight;
    if (hasMore && remaining < LOAD_AHEAD_PX) onLoadMore();
  };

  return (
    <>
      <SearchBox
        value={filterText}
        onChange={setFilterText}
        placeholder={tr("friends.search")}
      />
      <div
        ref={fade.ref}
        style={fade.style}
        onScroll={handleScroll}
        className={SCROLL_BOX}
      >
        <div className={cx(LIST_BOX)}>
          <Presence initial={false} mode="popLayout">
            {shown.map((item) => renderRow(item))}
          </Presence>
          {shown.length === 0 ? (
            <M.div {...FADE_IN} className={NO_MATCH}>
              {tr("friends.empty_search")}
            </M.div>
          ) : null}
        </div>
      </div>
    </>
  );
}
