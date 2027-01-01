import { useState as useS, type ReactNode as Node } from "react";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import { More2Fill as MoreGlyph } from "@mingcute/react";
import IconUserCheck from "~icons/ph/user-check-bold";
import IconUserPlus from "~icons/ph/user-plus-bold";
import IconUserMinus from "~icons/ph/user-minus-bold";
import IconGamepad from "~icons/ph/game-controller-bold";
import IconClock from "~icons/ph/clock-bold";
import IconCheck from "~icons/ph/check-bold";
import IconX from "~icons/ph/x-bold";
import { userDisplayName as displayNameOf } from "@/entities/user";
import { useTranslation as useTr } from "@/languages";
import { useNowPlaying as useNowPlayingFor } from "@/shared/realtime";
import { cn as cx } from "@/shared/lib";
import {
  ScrollableText as ScrollText,
  UserAvatar as Avatar,
} from "@/shared/ui";
import Menu, {
  type DropdownMenuItem as MenuItem,
} from "@/shared/ui/DropdownMenu";
import {
  formatAgo as agoText,
  formatSinceMonth as sinceMonth,
} from "../lib/format";
import {
  EASE as CURVE,
  ROW_MOTION as ROW_ANIM,
  ROW_TRANSITION as ROW_TWEEN,
} from "../lib/motion";
import type {
  FriendEntry as FriendItem,
  FriendPerson as Person,
  FriendRelation as Relation,
  RequestEntry as RequestItem,
  VisitorFriendEntry as VisitorEntry,
} from "../model/types";

const ROW_BASE =
  "relative flex h-14 shrink-0 items-center gap-3 rounded-item px-2 transition-colors duration-150";

const PILL_BASE =
  "inline-flex h-8 shrink-0 cursor-pointer items-center gap-[7px] rounded-full border-0 px-3 text-label font-[600] transition-[background-color,opacity,transform] duration-150 ease-out active:scale-[0.97] disabled:cursor-default disabled:opacity-50";

const PILL_ICON_ONLY = "w-8 justify-center px-0";

const DATE_TEXT = "shrink-0 text-caption font-[500] text-text-tertiary";

const MENU_BUTTON =
  "flex h-7 w-7 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent p-0 text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary active:scale-[0.96]";

const MENU_FADE_IN =
  "opacity-0 transition-opacity duration-150 group-hover:opacity-100";
const MENU_FADE_OPEN =
  "opacity-0 transition-opacity duration-150 group-hover:opacity-100 opacity-100";

export function personName(person: Person): string {
  return displayNameOf(person) || person.username || "";
}

function PresenceAvatar({
  person,
  online,
}: {
  person: Person;
  online?: boolean;
}) {
  const { t: tr } = useTr();
  return (
    <div className="relative shrink-0">
      <Avatar
        user={person}
        size={40}
        className="shrink-0 border-0 bg-bg-panel"
      />
      {online ? (
        <span
          role="img"
          aria-label={tr("now_playing.online")}
          className="pointer-events-none absolute -right-[3px] -bottom-[3px] size-[14px] rounded-full bg-bg-primary p-[2.5px]"
        >
          <span className="block size-full rounded-full bg-[#34c759]" />
        </span>
      ) : null}
    </div>
  );
}

function IdentityText({ person }: { person: Person }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-px">
      <ScrollText
        text={personName(person)}
        className="text-title leading-tight font-[600] text-text-primary"
      />
      {person.username ? (
        <ScrollText
          text={`@${person.username}`}
          className="text-body leading-tight font-[500] text-text-tertiary"
        />
      ) : null}
    </div>
  );
}

interface RowFrameProps {
  person: Person;
  onOpen?: (person: Person) => void;
  highlighted?: boolean;
  online?: boolean;
  children: Node;
}

/** a single 56px person row: avatar, identity text, then caller-provided actions */
function RowFrame({
  person,
  onOpen,
  highlighted,
  online,
  children,
}: RowFrameProps) {
  return (
    <M.div
      {...ROW_ANIM}
      onClick={onOpen ? () => onOpen(person) : undefined}
      className={cx(
        ROW_BASE,
        "group",
        onOpen && "cursor-pointer",
        highlighted ? "bg-fill-subtle" : "hover:bg-fill-subtle",
      )}
    >
      <PresenceAvatar person={person} online={online} />
      <IdentityText person={person} />
      {children}
    </M.div>
  );
}

const stopClick = (event: { stopPropagation: () => void }) =>
  event.stopPropagation();

/** the "More" overflow button: fades in on row hover and opens a dropdown anchored at the row end */
function HoverMenu({
  open,
  onOpenChange,
  items,
  triggerLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: MenuItem[];
  triggerLabel: string;
}) {
  const visibility = open ? MENU_FADE_OPEN : MENU_FADE_IN;
  return (
    <div
      onClick={stopClick}
      className={cx("absolute top-1/2 right-2 -translate-y-1/2", visibility)}
    >
      <Menu
        open={open}
        onOpenChange={onOpenChange}
        align="end"
        items={items}
        trigger={
          <button
            type="button"
            aria-label={triggerLabel}
            className={MENU_BUTTON}
          >
            <MoreGlyph size={18} />
          </button>
        }
      />
    </div>
  );
}

interface FriendRowProps {
  entry: FriendItem;
  live?: boolean;
  onRemove: (userId: string) => void;
  onOpen?: (person: Person) => void;
}

export function FriendRow({
  entry,
  live = true,
  onRemove,
  onOpen,
}: FriendRowProps) {
  const { t: tr, locale } = useTr();
  const watched = useNowPlayingFor(live ? entry.user.id : null);
  const online =
    watched?.status === "ready" ? watched.online : Boolean(entry.online);
  const [menuOpen, setMenuOpen] = useS(false);
  const date = sinceMonth(entry.since, locale);
  const removeItem: MenuItem = {
    id: "remove",
    label: tr("friends.remove"),
    icon: <IconUserMinus width={15} height={15} />,
    onClick: () => onRemove(entry.user.id),
  };
  return (
    <RowFrame
      person={entry.user}
      onOpen={onOpen}
      highlighted={menuOpen}
      online={online}
    >
      {date ? (
        <span
          className={cx(
            DATE_TEXT,
            "transition-opacity duration-150 group-hover:opacity-0",
            menuOpen && "opacity-0",
          )}
        >
          {tr("friends.since", { date })}
        </span>
      ) : null}
      <HoverMenu
        open={menuOpen}
        onOpenChange={setMenuOpen}
        triggerLabel={tr("friends.remove")}
        items={[removeItem]}
      />
    </RowFrame>
  );
}

export type SendState = "idle" | "sending" | "sent";

interface SendRowProps {
  entry: FriendItem;
  state: SendState;
  onSend: (userId: string) => void;
}

export function SendRow({ entry, state, onSend }: SendRowProps) {
  const { t: tr } = useTr();
  const sent = state === "sent";
  const tone = sent
    ? "bg-emerald-500/12 text-emerald-600 disabled:opacity-100 dark:bg-emerald-400/12 dark:text-emerald-400"
    : "bg-fill text-text-primary hover:bg-fill-strong";
  return (
    <RowFrame person={entry.user} online={entry.online}>
      <button
        type="button"
        disabled={state !== "idle"}
        onClick={() => onSend(entry.user.id)}
        className={cx(PILL_BASE, tone)}
      >
        {sent ? (
          <IconCheck width={14} height={14} className="shrink-0" />
        ) : null}
        {tr(sent ? "share.sent" : "share.send")}
      </button>
    </RowFrame>
  );
}

interface RoomMemberRowProps {
  person: Person;
  isHost: boolean;
  hasControl: boolean;
  onToggleControl: (userId: string) => void;
  onRemove: (userId: string) => void;
  onOpen?: (person: Person) => void;
}

export function RoomMemberRow({
  person,
  isHost,
  hasControl,
  onToggleControl,
  onRemove,
  onOpen,
}: RoomMemberRowProps) {
  const { t: tr } = useTr();
  const [menuOpen, setMenuOpen] = useS(false);
  const controlItem: MenuItem = {
    id: "control",
    label: tr(
      hasControl ? "player.room.revoke_control" : "player.room.give_control",
    ),
    icon: <IconGamepad width={15} height={15} />,
    onClick: () => onToggleControl(person.id),
  };
  const removeItem: MenuItem = {
    id: "remove",
    label: tr("player.room.remove_member"),
    icon: <IconUserMinus width={15} height={15} />,
    danger: true,
    onClick: () => onRemove(person.id),
  };
  return (
    <RowFrame person={person} onOpen={onOpen} highlighted={menuOpen}>
      {isHost ? (
        <span className={DATE_TEXT}>{tr("player.room.host")}</span>
      ) : null}
      {!isHost && hasControl ? (
        <span
          className={cx(
            DATE_TEXT,
            "inline-flex items-center gap-[5px] transition-opacity duration-150 group-hover:opacity-0",
            menuOpen && "opacity-0",
          )}
        >
          <IconGamepad width={13} height={13} />
          {tr("player.room.has_control")}
        </span>
      ) : null}
      {!isHost ? (
        <HoverMenu
          open={menuOpen}
          onOpenChange={setMenuOpen}
          triggerLabel={tr("player.room.remove_member")}
          items={[controlItem, removeItem]}
        />
      ) : null}
    </RowFrame>
  );
}

interface IncomingRowProps {
  entry: RequestItem;
  onAccept: (userId: string) => void;
  onDecline: (userId: string) => void;
  onOpen?: (person: Person) => void;
}

export function IncomingRow({
  entry,
  onAccept,
  onDecline,
  onOpen,
}: IncomingRowProps) {
  const { t: tr, locale } = useTr();
  return (
    <RowFrame person={entry.user} onOpen={onOpen}>
      <span className={DATE_TEXT}>
        {agoText(entry.createdAt, locale, tr("friends.just_now"))}
      </span>
      <div onClick={stopClick} className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onAccept(entry.user.id)}
          className={cx(
            PILL_BASE,
            "bg-text-primary text-bg-primary hover:brightness-90",
          )}
        >
          <IconCheck width={14} height={14} className="shrink-0" />
          {tr("friends.accept")}
        </button>
        <button
          type="button"
          aria-label={tr("friends.decline")}
          title={tr("friends.decline")}
          onClick={() => onDecline(entry.user.id)}
          className={cx(
            PILL_BASE,
            PILL_ICON_ONLY,
            "bg-fill text-text-primary hover:bg-fill-strong",
          )}
        >
          <IconX width={12} height={12} />
        </button>
      </div>
    </RowFrame>
  );
}

interface OutgoingRowProps {
  entry: RequestItem;
  onCancel: (userId: string) => void;
  onOpen?: (person: Person) => void;
}

export function OutgoingRow({ entry, onCancel, onOpen }: OutgoingRowProps) {
  const { t: tr, locale } = useTr();
  return (
    <RowFrame person={entry.user} onOpen={onOpen}>
      <span className={DATE_TEXT}>
        {agoText(entry.createdAt, locale, tr("friends.just_now"))}
      </span>
      <div onClick={stopClick} className="shrink-0">
        <button
          type="button"
          onClick={() => onCancel(entry.user.id)}
          className={cx(
            PILL_BASE,
            "bg-fill-subtle text-text-secondary hover:bg-fill hover:text-text-primary",
          )}
        >
          {tr("friends.cancel")}
        </button>
      </div>
    </RowFrame>
  );
}

interface AcceptedRowProps {
  person: Person;
  onUndo: (userId: string) => void;
}

const ACCEPTED_MOTION = {
  layout: "position" as const,
  initial: { opacity: 0, scale: 0.98 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0 },
  transition: ROW_TWEEN,
};

export function AcceptedRow({ person, onUndo }: AcceptedRowProps) {
  const { t: tr } = useTr();
  return (
    <M.div
      {...ACCEPTED_MOTION}
      className="flex h-14 shrink-0 items-center gap-2.5 rounded-item bg-emerald-400/10 px-2.5 text-label font-[600] text-emerald-300"
    >
      <IconCheck width={15} height={15} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        {tr("friends.now_friends", { name: personName(person) })}
      </span>
      <button
        type="button"
        onClick={() => onUndo(person.id)}
        className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-label font-[600] text-text-secondary transition-colors duration-150 hover:text-text-primary"
      >
        {tr("friends.undo")}
      </button>
    </M.div>
  );
}

interface VisitorRowProps {
  entry: VisitorEntry;
  onAdd: (userId: string) => void;
  onAccept: (userId: string) => void;
  onOpen?: (person: Person) => void;
}

const VISITOR_SWAP_MOTION = {
  initial: { opacity: 0, y: 6, filter: "blur(3px)" },
  animate: { opacity: 1, y: 0, filter: "blur(0px)" },
  exit: { opacity: 0, y: -6, filter: "blur(3px)" },
  transition: { duration: 0.2, ease: CURVE },
};

const VISITOR_PILL_BASE =
  "relative inline-flex h-8 shrink-0 items-center justify-center overflow-hidden rounded-full border-0 px-3 text-label font-[600] transition-[background-color,color] duration-200 ease-out";

/** pill styling and label for each relation the visitor can have with the owner */
const VISITOR_PRESENTATION: Record<
  Relation,
  { pill: string; label?: string; icon?: Node; clickable: boolean }
> = {
  friends: {
    pill: "cursor-default bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/12 dark:text-emerald-400",
    label: "profile.friend_status",
    icon: <IconUserCheck width={14} height={14} className="shrink-0" />,
    clickable: false,
  },
  sent: {
    pill: "cursor-default bg-fill-subtle text-text-tertiary",
    label: "profile.request_sent",
    icon: <IconClock width={14} height={14} className="shrink-0" />,
    clickable: false,
  },
  received: {
    pill: "cursor-pointer bg-text-primary text-bg-primary hover:brightness-90",
    label: "friends.accept",
    icon: <IconCheck width={14} height={14} className="shrink-0" />,
    clickable: true,
  },
  none: {
    pill: "cursor-pointer bg-fill text-text-primary hover:bg-fill-strong",
    label: "common.add",
    icon: <IconUserPlus width={14} height={14} className="shrink-0" />,
    clickable: true,
  },
  self: {
    pill: "cursor-pointer bg-fill text-text-primary hover:bg-fill-strong",
    clickable: false,
  },
};

export function VisitorRow({
  entry,
  onAdd,
  onAccept,
  onOpen,
}: VisitorRowProps) {
  const { t: tr } = useTr();
  const id = entry.user.id;
  const status = entry.friendship;
  const look = status ? VISITOR_PRESENTATION[status] : null;
  const label = look?.label ? tr(look.label) : undefined;
  const icon = look?.icon ?? null;
  const interactive = look?.clickable ?? false;

  const runAction = () => {
    if (status === "received") onAccept(id);
    else onAdd(id);
  };

  const action =
    !icon || !label ? null : (
      <M.button
        type="button"
        layout
        disabled={!interactive}
        aria-label={label}
        whileTap={interactive ? { scale: 0.95 } : undefined}
        transition={{
          layout: { duration: 0.24, ease: CURVE },
          scale: { duration: 0.14, ease: CURVE },
        }}
        onClick={interactive ? runAction : undefined}
        className={cx(VISITOR_PILL_BASE, look?.pill)}
      >
        <Presence mode="popLayout" initial={false}>
          <M.span
            key={status}
            {...VISITOR_SWAP_MOTION}
            className="inline-flex items-center gap-[6px] whitespace-nowrap"
          >
            {icon}
            <span>{label}</span>
          </M.span>
        </Presence>
      </M.button>
    );

  return (
    <RowFrame person={entry.user} onOpen={onOpen}>
      {action ? (
        <div onClick={stopClick} className="shrink-0">
          {action}
        </div>
      ) : null}
    </RowFrame>
  );
}
