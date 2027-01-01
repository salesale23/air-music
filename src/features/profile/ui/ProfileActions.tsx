import * as react from "react";
import * as frameMotion from "framer-motion";
import {
  Edit2Fill as EditIcon,
  ShareForwardFill as ShareIcon,
} from "@mingcute/react";
import DiscordIcon from "~icons/akar-icons/discord-fill";
import AddUserIcon from "~icons/ph/user-plus-bold";
import CheckedUserIcon from "~icons/ph/user-check-bold";
import DropUserIcon from "~icons/ph/user-minus-bold";
import HourglassIcon from "~icons/ph/clock-bold";
import TickIcon from "~icons/ph/check-bold";
import CrossIcon from "~icons/ph/x-bold";
import { useTranslation as translate } from "@/languages";
import { cn as cx } from "@/shared/lib";
import { formatFriendsSince as sinceLabel } from "../lib/formatProfileStats";
import {
  ScrollableText as ScrollText,
  showToast as notify,
  UserAvatar as Avatar,
} from "@/shared/ui";
import MenuPanel from "@/shared/ui/DropdownMenu";
import type { FriendsTab as FriendsPane } from "@/features/friends";
import type {
  ProfileFriends as FriendsSummary,
  ProfileFriendship as FriendshipState,
  ProfileLinks,
} from "../model/types";

const { useEffect, useRef, useState } = react;
type ReactNode = react.ReactNode;

const CURVE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const PILL_BASE_TEXT = cx(
  "inline-flex h-8 min-w-0 shrink-0 items-center gap-2 rounded-full border-0 px-3 text-label font-[600] transition-[background-color,transform] duration-150 ease-out",
);
const ACTION_PILL_TEXT =
  "cursor-pointer bg-fill text-text-primary hover:bg-fill-strong active:scale-[0.97] disabled:cursor-default disabled:opacity-40 disabled:hover:bg-fill disabled:active:scale-100";
const ACTION_PILL = cx(PILL_BASE_TEXT, ACTION_PILL_TEXT);
const PRIMARY_PILL_TEXT =
  "cursor-pointer bg-text-primary text-bg-primary hover:brightness-90 active:scale-[0.97]";
const PRIMARY_PILL = cx(PILL_BASE_TEXT, PRIMARY_PILL_TEXT);
const ROW_CLASS = "flex max-w-full min-w-0 flex-nowrap justify-end gap-2";
const MAX_AVATARS = 4;
const ICON_ONLY = "w-8 justify-center px-0";
const FRIEND_ROW_CLASS = cx(
  "group flex h-[26px] min-w-0 items-center gap-2 text-label text-text-secondary",
);
const FRIEND_COUNT =
  "truncate leading-[22px] transition-colors duration-150 group-hover:text-text-primary";
const ICON_SLOT = "flex size-[15px] shrink-0 items-center justify-center";
const ICON_SIZE = { width: 15, height: 15 };
const STACK_CLASS = "flex shrink-0 items-center";
const TRUNCATE_CLASS = "truncate";
const DOT_CLASS =
  "size-[7px] shrink-0 rounded-full bg-[#FF3B30] dark:bg-[#FF453A]";
const INCOMING_DOT_CLASS =
  "size-[7px] rounded-full bg-[#FF3B30] dark:bg-[#FF453A]";
const REQUEST_BADGE_CLASS =
  "gap-[7px] bg-[#FF3B30]/12 pr-3 pl-2.5 text-[#FF3B30] hover:bg-[#FF3B30]/18 active:scale-[0.97] dark:bg-[#FF453A]/15 dark:text-[#FF453A] dark:hover:bg-[#FF453A]/22";
const CHECK_OVERLAY_CLASS =
  "absolute inset-0 flex items-center justify-center text-emerald-500 dark:text-emerald-400";
const LABEL_OVERLAY_CLASS =
  "absolute inset-0 flex min-w-0 items-center justify-center gap-2 px-3";
const COPY_PILL_EXTRA_CLASS =
  "relative min-w-24 max-w-[200px] shrink justify-center overflow-hidden";
const SIZER_CLASS = "invisible flex min-w-0 items-center gap-2";
const CHECK_ICON_CLASS = "shrink-0 text-emerald-400";
const ACTIONS_ROOT_CLASS = "flex max-w-[444px] min-w-0 flex-col items-end";
const INCOMING_CHIP_CLASS =
  "inline-flex h-[26px] shrink-0 items-center gap-[7px] rounded-full bg-[#FF3B30]/12 pr-2.5 pl-2 text-body font-[700] text-[#FF3B30] dark:bg-[#FF453A]/15 dark:text-[#FF453A]";
const AVATAR_RING_CLASS =
  "rounded-full !bg-[#e6e6e8] dark:!bg-[#262629] ring-2 ring-[#eeeef1] dark:ring-[#161618]";

/** the little pop a count badge makes when it first shows up */
const BADGE_POP = {
  initial: { scale: 0.85, opacity: 0 },
  animate: { scale: 1, opacity: 1 },
  transition: { duration: 0.14, ease: CURVE },
};

/** the swap between a social pill's label and its copied check mark */
const PILL_SWITCH = {
  initial: { y: 30, opacity: 0, filter: "blur(3px)" },
  animate: { y: 0, opacity: 1, filter: "blur(0px)" },
  exit: { y: -12, opacity: 0, filter: "blur(4px)" },
  transition: { duration: 0.45, ease: CURVE },
};

function AvatarStack({ members }: { members: FriendsSummary["preview"] }) {
  if (!members.length) return null;
  return (
    <span className={STACK_CLASS}>
      {members.map((member, idx) => (
        <Avatar
          key={member.username ?? idx}
          user={member}
          size={22}
          className={cx(AVATAR_RING_CLASS, idx > 0 && "-ml-[7px]")}
        />
      ))}
    </span>
  );
}

function RequestBadge({
  count,
  onOpen,
}: {
  count: number;
  onOpen?: () => void;
}) {
  const { t: tr } = translate();
  return (
    <frameMotion.motion.button
      type="button"
      {...BADGE_POP}
      onClick={onOpen}
      className={cx(
        PILL_BASE_TEXT,
        REQUEST_BADGE_CLASS,
        onOpen ? "cursor-pointer" : "cursor-default",
      )}
    >
      <span className={DOT_CLASS} />
      <span className={TRUNCATE_CLASS}>
        {tr("friends.requests_count", { count })}
      </span>
    </frameMotion.motion.button>
  );
}

function FriendSummary({
  friends,
  pending,
  onOpen,
}: {
  friends?: FriendsSummary;
  pending: number;
  onOpen?: () => void;
}) {
  const { t: tr } = translate();
  const preview = (friends?.preview ?? []).slice(0, MAX_AVATARS);
  const count = friends?.count ?? 0;

  const inner = (
    <>
      {count > 0 ? (
        <span className={FRIEND_COUNT}>{tr("profile.friends", { count })}</span>
      ) : null}
      <AvatarStack members={preview} />
      {pending > 0 ? (
        <frameMotion.motion.span {...BADGE_POP} className={INCOMING_CHIP_CLASS}>
          <span className={INCOMING_DOT_CLASS} />
          {tr("friends.requests_count", { count: pending })}
        </frameMotion.motion.span>
      ) : null}
    </>
  );

  if (!onOpen) return <div className={FRIEND_ROW_CLASS}>{inner}</div>;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        FRIEND_ROW_CLASS,
        "cursor-pointer border-0 bg-transparent p-0",
      )}
    >
      {inner}
    </button>
  );
}

function ShareAction({
  compact,
  onShare,
}: {
  compact: boolean;
  onShare?: () => void;
}) {
  const { t: tr } = translate();
  const label = tr("profile.share");
  const compactClass = compact
    ? ICON_ONLY
    : "@max-[700px]:w-8 @max-[700px]:justify-center @max-[700px]:px-0";
  return (
    <button
      type="button"
      disabled={!onShare}
      onClick={onShare}
      aria-label={label}
      title={label}
      className={cx(ACTION_PILL, compactClass)}
    >
      <ShareIcon size={15} className="shrink-0" />
      {compact ? null : (
        <span className="truncate @max-[700px]:hidden">{label}</span>
      )}
    </button>
  );
}

function EditAction({
  compact,
  onEdit,
}: {
  compact: boolean;
  onEdit: () => void;
}) {
  const { t: tr } = translate();
  const label = tr("profile.edit_profile");
  return (
    <button
      type="button"
      onClick={onEdit}
      aria-label={label}
      title={compact ? label : undefined}
      className={cx(ACTION_PILL, compact && ICON_ONLY)}
    >
      <EditIcon size={15} className="shrink-0" />
      {compact ? null : <span className={TRUNCATE_CLASS}>{label}</span>}
    </button>
  );
}

interface ProfileActionsModel {
  links?: ProfileLinks;
  friends?: FriendsSummary;
  onShare?: () => void;
  friendship?: FriendshipState;
  onEdit?: () => void;
  incomingRequests?: number | undefined;
  onOpenFriends?: (tab: FriendsPane) => void;
}

export const ProfileActions = ({
  links,
  friends,
  onShare,
  friendship,
  onEdit,
  incomingRequests = 0,
  onOpenFriends,
}: ProfileActionsModel) => {
  const withFriends = Boolean(friends && friends.count > 0);
  const withDiscord = Boolean(links?.discord);
  const narrowShare = withFriends && (withDiscord || Boolean(friendship));
  const narrowSlot = withFriends && withDiscord;

  const fallbackTab: FriendsPane =
    incomingRequests > 0 ? "requests" : "friends";
  const pendingBadge =
    !withFriends && incomingRequests > 0 ? (
      <RequestBadge
        count={incomingRequests}
        onOpen={onOpenFriends ? () => onOpenFriends("requests") : undefined}
      />
    ) : null;

  const discordPill = links?.discord ? (
    <CopyPill
      icon={<DiscordIcon {...ICON_SIZE} />}
      label={links.discord}
      valueToCopy={links.discord.replace(/^@/, "")}
    />
  ) : null;

  let main: ReactNode = null;
  if (onEdit) {
    main = <EditAction compact={withFriends} onEdit={onEdit} />;
  } else if (friendship) {
    main = <RelationSlot friendship={friendship} compact={narrowSlot} />;
  }

  return (
    <div className={cx(ACTIONS_ROOT_CLASS, withFriends ? "gap-2.5" : "gap-2")}>
      {withFriends ? (
        <FriendSummary
          friends={friends}
          pending={incomingRequests}
          onOpen={onOpenFriends ? () => onOpenFriends(fallbackTab) : undefined}
        />
      ) : null}
      <div className={ROW_CLASS}>
        {discordPill}
        <ShareAction compact={narrowShare} onShare={onShare} />
        {withFriends ? main : null}
      </div>
      {!withFriends && (pendingBadge || main) ? (
        <div className={ROW_CLASS}>
          {pendingBadge}
          {main}
        </div>
      ) : null}
    </div>
  );
};

function RelationSlot({
  friendship,
  compact,
}: {
  friendship: FriendshipState;
  compact: boolean;
}) {
  const { t: tr, locale } = translate();
  const [menuVisible, setMenuVisible] = useState(false);
  const withSize = (base: string) => cx(base, compact && ICON_ONLY);
  const relation = friendship;
  const sizedLabel = (text: string) =>
    compact ? null : <span className={TRUNCATE_CLASS}>{text}</span>;

  if (relation.status === "none") {
    const text = tr("profile.add_friend");
    return (
      <button
        type="button"
        onClick={relation.onAdd}
        aria-label={text}
        title={compact ? text : undefined}
        className={withSize(PRIMARY_PILL)}
      >
        <AddUserIcon {...ICON_SIZE} className="shrink-0" />
        {sizedLabel(text)}
      </button>
    );
  }

  if (relation.status === "sent") {
    const text = tr("profile.request_sent");
    return (
      <button
        type="button"
        onClick={relation.onCancel}
        aria-label={text}
        title={tr("profile.request_cancel")}
        className={withSize(cx(ACTION_PILL, "text-text-secondary"))}
      >
        <HourglassIcon {...ICON_SIZE} className="shrink-0" />
        {sizedLabel(text)}
      </button>
    );
  }

  if (relation.status === "received") {
    const accept = tr("profile.request_accept");
    const decline = tr("profile.request_decline");
    return (
      <>
        <button
          type="button"
          onClick={relation.onAccept}
          aria-label={accept}
          title={compact ? accept : undefined}
          className={withSize(PRIMARY_PILL)}
        >
          <TickIcon {...ICON_SIZE} className="shrink-0" />
          {sizedLabel(accept)}
        </button>
        <button
          type="button"
          onClick={relation.onDecline}
          aria-label={decline}
          title={decline}
          className={cx(ACTION_PILL, ICON_ONLY)}
        >
          <CrossIcon width={13} height={13} className="shrink-0" />
        </button>
      </>
    );
  }

  const since = sinceLabel(relation.since, locale);
  const status = tr("profile.friend_status");
  const title = menuVisible
    ? undefined
    : since
      ? tr("profile.friend_since", { date: since })
      : status;

  return (
    <MenuPanel
      open={menuVisible}
      onOpenChange={setMenuVisible}
      align="end"
      items={[
        {
          id: "remove",
          label: tr("profile.friend_remove"),
          icon: <DropUserIcon {...ICON_SIZE} />,
          onClick: relation.onRemove,
        },
      ]}
      trigger={
        <button
          type="button"
          aria-label={status}
          title={title}
          className={withSize(ACTION_PILL)}
        >
          <CheckedUserIcon {...ICON_SIZE} className={CHECK_ICON_CLASS} />
          {sizedLabel(status)}
        </button>
      }
    />
  );
}

function CopyPill({
  icon,
  label,
  valueToCopy,
}: {
  icon: ReactNode;
  label: string;
  valueToCopy: string;
}) {
  const { t: tr } = translate();
  const [done, setDone] = useState(false);
  const timerRef = useRef<number>(undefined);

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const copyLink = () => {
    const clipboard = navigator.clipboard;
    if (!clipboard) return;
    void clipboard
      .writeText(valueToCopy)
      .then(() => {
        notify(tr("profile.copied"), "checkmark");
        setDone(true);
        window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => setDone(false), 2000);
      })
      .catch(() => undefined);
  };

  const slotContent = done ? (
    <frameMotion.motion.span
      key="check"
      {...PILL_SWITCH}
      className={CHECK_OVERLAY_CLASS}
    >
      <TickIcon {...ICON_SIZE} />
    </frameMotion.motion.span>
  ) : (
    <frameMotion.motion.span
      key="label"
      {...PILL_SWITCH}
      className={LABEL_OVERLAY_CLASS}
    >
      <span className={ICON_SLOT}>{icon}</span>
      <ScrollText text={label} />
    </frameMotion.motion.span>
  );

  return (
    <button
      type="button"
      onClick={copyLink}
      title={label}
      className={cx(ACTION_PILL, COPY_PILL_EXTRA_CLASS)}
    >
      {/* hidden sizer holds the pill width steady while the check mark swaps in */}
      <span aria-hidden className={SIZER_CLASS}>
        <span className={ICON_SLOT}>{icon}</span>
        <span className={TRUNCATE_CLASS}>{label}</span>
      </span>
      <frameMotion.AnimatePresence initial={false}>
        {slotContent}
      </frameMotion.AnimatePresence>
    </button>
  );
}
