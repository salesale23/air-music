import { useRef } from "react";
import { CloseLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { userDisplayName } from "@/entities/user";
import Dialog from "@/shared/ui/Dialog";
import {
  DIALOG_BODY_14_CLASS,
  DialogHeader,
  FLAT_BACKDROP_CLASS,
  FLAT_PANEL_CLASS,
  Panel,
  ScrollableText,
  UserAvatar,
} from "@/shared/ui";
import { cn } from "@/shared/lib";
import { useScrollFadeMask } from "@/shared/hooks";
import type { ProfileCard } from "../model/types";
import { PROFILE_NAME_CLASS } from "./ProfileIdentity";

interface ProfileBioModalProps {
  open: boolean;
  onClose: () => void;
  person: ProfileCard;
  bio: string;
}

const CLOSE_BUTTON_CLASS =
  "absolute top-[10px] right-[10px] z-10 inline-flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-[9px] border-0 bg-transparent p-0 text-text-tertiary transition-colors hover:bg-fill hover:text-text-primary";
const BIO_SCROLL_CLASS =
  "max-h-[320px] overflow-y-auto px-[14px] py-[12px] text-body font-[400] leading-[1.6] break-words whitespace-pre-line text-text-secondary select-text";

function BioHeader({
  person,
  noName,
}: {
  person: ProfileCard;
  noName: string;
}) {
  const name = userDisplayName(person) || noName;
  const handle = person.username ? `@${person.username}` : null;
  const badge = person.badge ? (
    <span className="flex shrink-0 origin-left scale-[0.75] text-text-primary">
      {person.badge}
    </span>
  ) : null;
  const title = (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1.5">
        <ScrollableText
          text={name}
          className={cn(
            "text-[19px] leading-[1.2] text-text-primary",
            PROFILE_NAME_CLASS,
          )}
        />
        {badge}
      </span>
      {handle ? (
        <ScrollableText
          text={handle}
          className="text-caption font-[500] text-text-tertiary"
        />
      ) : null}
    </span>
  );

  return (
    <div className="flex items-center gap-[12px] pr-[24px]">
      <UserAvatar
        user={person}
        size={44}
        className="shrink-0 border-0 bg-bg-panel"
      />
      <DialogHeader className="min-w-0 flex-1 items-center" title={title} />
    </div>
  );
}

export function ProfileBioModal({
  open,
  onClose,
  person,
  bio,
}: ProfileBioModalProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [mask, measureMask] = useScrollFadeMask(
    scrollRef,
    open,
    { threshold: 2, fade: 7 },
    bio,
  );
  const fadeStyle = mask
    ? { WebkitMaskImage: mask, maskImage: mask }
    : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next ? onClose() : undefined)}
      maxWidth={440}
      zIndex={260}
      backdropClassName={FLAT_BACKDROP_CLASS}
      className={`pt-[20px] ${FLAT_PANEL_CLASS}`}
    >
      <div className={DIALOG_BODY_14_CLASS}>
        <BioHeader person={person} noName={t("profile.no_name")} />
        <button
          type="button"
          aria-label={t("common.close")}
          onClick={onClose}
          className={CLOSE_BUTTON_CLASS}
        >
          <CloseLine size={17} />
        </button>
        <Panel className="overflow-hidden">
          <div
            ref={scrollRef}
            onScroll={measureMask}
            className={BIO_SCROLL_CLASS}
            style={fadeStyle}
          >
            {bio}
          </div>
        </Panel>
      </div>
    </Dialog>
  );
}
