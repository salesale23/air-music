import { useEffect, useRef, useState } from "react";
import { CameraLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { ScrollableText, UserAvatar } from "@/shared/ui";
import { userDisplayName } from "@/entities/user";
import { badgeAlignOf } from "@/entities/badge";
import { cn } from "@/shared/lib";
import type { ProfileCard } from "../model/types";
import { ProfileBioModal } from "./ProfileBioModal";
import { useProfilePresence } from "../hooks/useProfilePresence";
import { OnlineDot } from "./OnlineDot";

/** the name font on a profile: one for everyone (picking another is a Plus feature) */
export const PROFILE_NAME_CLASS = "font-sans font-[600] tracking-[-0.02em]";

const AVATAR_BUTTON_CLASS =
  "group relative block cursor-pointer rounded-item border-0 bg-transparent p-0 active:scale-[0.97] transition-transform duration-100";
const AVATAR_OVERLAY_CLASS =
  "absolute inset-0 flex items-center justify-center rounded-item bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100";
const ABOUT_TEXT_CLASS =
  "m-0 line-clamp-2 min-w-0 text-body leading-[18px] font-[500] break-words whitespace-pre-line text-text-secondary select-text";
const ABOUT_MORE_CLASS =
  "group absolute right-0 bottom-0 h-[18px] transform-gpu cursor-pointer border-0 bg-[linear-gradient(to_right,transparent,#eeeef1_28px)] py-0 pr-0 pl-9 text-body leading-[18px] font-[600] dark:bg-[linear-gradient(to_right,transparent,#161618_28px)]";
const NAME_TEXT_CLASS =
  "m-0 min-w-0 text-[38px] leading-[1.05] text-text-primary";
const BADGE_STRIP_CLASS = "flex shrink-0 text-[38px] text-text-primary";
const HANDLE_CLASS = "text-title leading-[1.2] text-text-secondary";
const AVATAR_SIZE = 72;

interface ProfileIdentityProps {
  profile: ProfileCard;
  /** edit mode: the avatar itself becomes the button that changes it */
  onPickAvatar?: () => void;
}

/** the avatar, inside a button that picks a new one while editing */
function AvatarPicker({
  profile,
  onPickAvatar,
}: Pick<ProfileIdentityProps, "profile" | "onPickAvatar">) {
  const { t } = useTranslation();
  const face = (
    <UserAvatar
      user={profile}
      size={AVATAR_SIZE}
      className="border-0 bg-bg-panel"
    />
  );
  if (!onPickAvatar) return face;

  return (
    <button
      type="button"
      aria-label={t("profile.edit.change_avatar")}
      onClick={onPickAvatar}
      className={AVATAR_BUTTON_CLASS}
    >
      {face}
      <span className={AVATAR_OVERLAY_CLASS}>
        <CameraLine size={22} />
      </span>
    </button>
  );
}

/** the badge strip beside the name, set in the name's own font: one cap height of it */
function NameBadge({ badge }: { badge: ProfileCard["badge"] }) {
  if (!badge) return null;
  return (
    <span className={cn(BADGE_STRIP_CLASS, PROFILE_NAME_CLASS)}>{badge}</span>
  );
}

export function ProfileIdentity({
  profile,
  onPickAvatar,
}: ProfileIdentityProps) {
  const { t } = useTranslation();
  const presence = useProfilePresence(profile);
  const displayName = userDisplayName(profile);

  return (
    <div className="flex max-w-[400px] min-w-0 items-center gap-4">
      <div className="relative shrink-0">
        <AvatarPicker profile={profile} onPickAvatar={onPickAvatar} />
        <OnlineDot presence={presence} />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <div
          className="flex min-w-0 items-baseline gap-2"
          // the badge strip meets the middle of the capitals, or of the lowercase letters
          data-badge-align={badgeAlignOf(displayName)}
        >
          <h2 className={cn(NAME_TEXT_CLASS, PROFILE_NAME_CLASS)}>
            {displayName ? (
              <ScrollableText text={displayName} className="pb-0.5" />
            ) : (
              <span className="text-text-tertiary">{t("profile.no_name")}</span>
            )}
          </h2>
          <NameBadge badge={profile.badge} />
        </div>
        {profile.username ? (
          <ScrollableText
            text={`@${profile.username}`}
            className={HANDLE_CLASS}
          />
        ) : null}
      </div>
    </div>
  );
}

interface ProfileAboutProps {
  bio?: string | null;
  person: ProfileCard;
}

/** whether the clamped bio still has lines hidden below the second one */
function useBioOverflow(text: string) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const check = () => {
      setOverflowing(node.scrollHeight - node.clientHeight > 1);
    };
    check();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(check);
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [text]);

  return { ref, overflowing };
}

export function ProfileAbout({ bio, person }: ProfileAboutProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const text = bio?.trim() ?? "";
  const { ref, overflowing } = useBioOverflow(text);
  if (!text) return null;

  return (
    <>
      <div className="relative min-w-0">
        <p ref={ref} className={ABOUT_TEXT_CLASS}>
          {text}
        </p>
        {overflowing ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={ABOUT_MORE_CLASS}
          >
            <span className="font-[500] text-text-tertiary">… </span>
            <span className="text-text-secondary transition-colors duration-150 ease-out group-hover:text-text-primary">
              {t("profile.bio_more")}
            </span>
          </button>
        ) : null}
      </div>
      <ProfileBioModal
        open={open}
        onClose={() => setOpen(false)}
        person={person}
        bio={text}
      />
    </>
  );
}
