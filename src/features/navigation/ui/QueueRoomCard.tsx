import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { LinkLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import {
  DialogActions,
  DialogButton,
  Tooltip,
  UserAvatar,
  type UserAvatarProps,
} from "@/shared/ui";
import { RoomControlMorphIcon } from "./RoomControlMorphIcon";
import { RoomMembersModal } from "./RoomMembersModal";

const MAX_STACKED_AVATARS = 3;
const STACK_AVATAR_SIZE = 18;
const STACK_OVERLAP = 6;
const STACK_GAP = 2;
// each avatar is cut where the next one sits, leaving a see-through gap
const STACK_CUTOUT_RADIUS = STACK_AVATAR_SIZE / 2 + STACK_GAP;
const STACK_CUTOUT_OFFSET = STACK_AVATAR_SIZE * 1.5 - STACK_OVERLAP;
const STACK_CUTOUT_MASK = `radial-gradient(circle ${STACK_CUTOUT_RADIUS}px at ${STACK_CUTOUT_OFFSET}px 50%, transparent ${STACK_CUTOUT_RADIUS - 0.5}px, #000 ${STACK_CUTOUT_RADIUS}px)`;

const ACTION_CLASS = "!h-[34px] !rounded-control !text-body";
const CARD_CLASS =
  "flex flex-col gap-[8px] rounded-item bg-fill-subtle p-[10px] select-none";
const SKELETON_CARD_CLASS =
  "flex flex-col gap-[8px] rounded-item bg-fill-subtle p-[10px]";
const HEADER_ROW_CLASS = "flex min-w-0 items-center gap-[10px]";
const IDENTITY_COLUMN_CLASS = "flex min-w-0 flex-1 flex-col gap-[3px]";
const TITLE_CLASS =
  "truncate text-label font-[600] leading-[18px] text-text-primary";
const MEMBERS_BUTTON_CLASS =
  "flex h-[18px] min-w-0 cursor-pointer items-center gap-[5px] self-start border-0 bg-transparent p-0 transition-opacity duration-150 hover:opacity-80";
const AVATAR_ROW_CLASS = "flex shrink-0 items-center";
const STACK_SLOT_CLASS = "shrink-0 rounded-full";
const STACK_AVATAR_CLASS = "rounded-full border-0";
const LISTENING_CLASS =
  "truncate text-caption leading-[18px] tabular-nums text-text-tertiary";
const CONTROL_BUTTON_CLASS =
  "inline-flex shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-[4px] text-text-secondary transition-[color,transform] duration-150 hover:text-text-primary active:scale-[0.9]";
const SKELETON_HEADER_CLASS = "flex items-center gap-[10px]";
const SKELETON_AVATAR_CLASS =
  "size-[40px] shrink-0 animate-pulse rounded-item bg-fill";
const SKELETON_LINES_CLASS = "flex flex-1 flex-col gap-[6px]";
const SKELETON_TITLE_CLASS = "h-[13px] w-[45%] animate-pulse rounded bg-fill";
const SKELETON_SUBTITLE_CLASS =
  "h-[11px] w-[30%] animate-pulse rounded bg-fill-subtle";
const SKELETON_ACTIONS_CLASS = "flex gap-[8px]";
const SKELETON_ACTION_CLASS =
  "h-[34px] flex-1 animate-pulse rounded-control bg-fill";

const AVATAR_FADE = {
  initial: { opacity: 0, scale: 0.85 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.85 },
  transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const },
};
const SKELETON_ACTION_SLOTS = [0, 1, 2];
const CONTROL_LABEL_KEYS = {
  shared: "player.room.control_shared",
  hostOnly: "player.room.control_host_only",
} as const;

type RoomUser = NonNullable<UserAvatarProps["user"]> & { id: string };

export interface QueueRoomCardProps {
  host: RoomUser;
  name: string;
  participants: RoomUser[];
  participantCount: number;
  allowControl: boolean;
  onAllowControlChange: (allow: boolean) => void;
  onCopyLink: () => void;
  onInvite: () => void;
  onEnd: () => void;
  onRemoveParticipant: (userId: string) => void;
  /** listeners given control one by one, on top of `allowControl` for everyone */
  controllerIds: ReadonlySet<string>;
  onToggleParticipantControl: (userId: string) => void;
}

function controlLabelFor(
  t: (key: string) => string,
  allowControl: boolean,
): string {
  return t(
    allowControl ? CONTROL_LABEL_KEYS.shared : CONTROL_LABEL_KEYS.hostOnly,
  );
}

function ParticipantStack({
  users,
  count,
  onOpen,
}: {
  users: RoomUser[];
  count: number;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t("player.room.members")}
      className={MEMBERS_BUTTON_CLASS}
    >
      <div className={AVATAR_ROW_CLASS}>
        <AnimatePresence initial={false}>
          {users.map((user, index) => (
            <motion.div
              key={user.id}
              {...AVATAR_FADE}
              className={STACK_SLOT_CLASS}
              style={{
                marginLeft: index > 0 ? -STACK_OVERLAP : 0,
                maskImage:
                  index < users.length - 1 ? STACK_CUTOUT_MASK : undefined,
              }}
            >
              <UserAvatar
                user={user}
                size={STACK_AVATAR_SIZE}
                className={STACK_AVATAR_CLASS}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      <AnimatePresence initial={false}>
        {count > 0 && (
          <motion.span {...AVATAR_FADE} className={LISTENING_CLASS}>
            {t("player.room.listening", { count })}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

function ControlToggle({
  allowControl,
  label,
  onChange,
}: {
  allowControl: boolean;
  label: string;
  onChange: (allow: boolean) => void;
}) {
  return (
    <Tooltip content={label} side="bottom" sideOffset={8}>
      <button
        type="button"
        onClick={() => onChange(!allowControl)}
        aria-label={label}
        aria-pressed={allowControl}
        className={CONTROL_BUTTON_CLASS}
      >
        <RoomControlMorphIcon shared={allowControl} size={20} />
      </button>
    </Tooltip>
  );
}

function RoomActions({
  onCopyLink,
  onInvite,
  onEnd,
}: {
  onCopyLink: () => void;
  onInvite: () => void;
  onEnd: () => void;
}) {
  const { t } = useTranslation();
  return (
    <DialogActions>
      <DialogButton className={ACTION_CLASS} onClick={onCopyLink}>
        <LinkLine size={14} />
        {t("player.room.copy_link")}
      </DialogButton>
      <DialogButton className={ACTION_CLASS} onClick={onInvite}>
        {t("player.room.invite")}
      </DialogButton>
      <DialogButton variant="danger" className={ACTION_CLASS} onClick={onEnd}>
        {t("player.room.end")}
      </DialogButton>
    </DialogActions>
  );
}

export function QueueRoomCard({
  host,
  name,
  participants,
  participantCount,
  allowControl,
  onAllowControlChange,
  onCopyLink,
  onInvite,
  onEnd,
  onRemoveParticipant,
  controllerIds,
  onToggleParticipantControl,
}: QueueRoomCardProps) {
  const { t } = useTranslation();
  const [membersOpen, setMembersOpen] = useState(false);
  const stacked = participants.slice(0, MAX_STACKED_AVATARS);
  const controlLabel = controlLabelFor(t, allowControl);

  return (
    <div className={CARD_CLASS}>
      <div className={HEADER_ROW_CLASS}>
        <UserAvatar user={host} size={40} />
        <div className={IDENTITY_COLUMN_CLASS}>
          <span className={TITLE_CLASS}>
            {t("player.room.title", { name })}
          </span>
          <ParticipantStack
            users={stacked}
            count={participantCount}
            onOpen={() => setMembersOpen(true)}
          />
        </div>
        <ControlToggle
          allowControl={allowControl}
          label={controlLabel}
          onChange={onAllowControlChange}
        />
      </div>

      <RoomActions onCopyLink={onCopyLink} onInvite={onInvite} onEnd={onEnd} />

      <RoomMembersModal
        open={membersOpen}
        onClose={() => setMembersOpen(false)}
        host={host}
        members={participants}
        memberCount={participantCount}
        controllerIds={controllerIds}
        onToggleControl={onToggleParticipantControl}
        onRemove={onRemoveParticipant}
      />
    </div>
  );
}

export function QueueRoomCardSkeleton() {
  return (
    <div aria-hidden className={SKELETON_CARD_CLASS}>
      <div className={SKELETON_HEADER_CLASS}>
        <div className={SKELETON_AVATAR_CLASS} />
        <div className={SKELETON_LINES_CLASS}>
          <div className={SKELETON_TITLE_CLASS} />
          <div className={SKELETON_SUBTITLE_CLASS} />
        </div>
      </div>
      <div className={SKELETON_ACTIONS_CLASS}>
        {SKELETON_ACTION_SLOTS.map((slot) => (
          <div key={slot} className={SKELETON_ACTION_CLASS} />
        ))}
      </div>
    </div>
  );
}

export default QueueRoomCard;
