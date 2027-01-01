import { useTranslation } from "@/languages";
import { useAuthStore } from "@/features/auth";
import { useMyBadges } from "@/features/discord";
import { useDevProfileArt } from "@/features/profile";
import { badgeAlignOf, AirBadges, UserStatusSymbol } from "@/entities/badge";
import { userDisplayName } from "@/entities/user";
import { cn } from "@/shared/lib";
import { UserAvatar } from "@/shared/ui";
import { RollText } from "./AccountTiles";
import { formatMonth } from "./accountFormat";

const PROFILE_NAME_FONT = "font-[600] tracking-[-0.4px]";
const AVATAR_SIZE = 64;
const STATUS_SIZE = 20;
const AVATAR_CLASS =
  "border-0 bg-bg-panel [mask-image:radial-gradient(circle_at_60px_60px,transparent_11px,#000_11.5px)]";
const NAME_CLASS = cn(
  "truncate pb-[2px] text-[28px] leading-[1.15] text-text-primary",
  PROFILE_NAME_FONT,
);
const BADGES_CLASS = cn("text-[28px]", PROFILE_NAME_FONT);
const ONLINE_DOT_CLASS =
  "absolute -right-[3px] -bottom-[3px] size-[14px] rounded-full bg-emerald-500";
const ADMIN_BADGE_CLASS =
  "shrink-0 rounded-full bg-accent-primary px-[7px] py-[2px] text-[10px] font-[700] tracking-[0.04em] text-white uppercase";

export function AccountMiniProfile() {
  const { t, locale } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const badges = useMyBadges();
  const devArt = useDevProfileArt();
  const isBeta = false;
  if (!user) return null;

  const name = userDisplayName(user) ?? "Air";
  const avatarUser = { ...user, avatarUrl: user.avatarUrl ?? devArt.avatarUrl };
  const memberSince = user.createdAt
    ? t("settings.account.member_since", {
        date: formatMonth(user.createdAt, locale),
      })
    : null;
  const details = [
    user.username ? `@${user.username}` : user.email,
    memberSince,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex items-center gap-[14px] px-[2px] pt-[4px] pb-[4px]">
      <div className="relative shrink-0">
        <UserAvatar
          user={avatarUser}
          size={AVATAR_SIZE}
          className={AVATAR_CLASS}
        />
        <span className={ONLINE_DOT_CLASS} />
      </div>
      <div className="flex min-w-0 flex-col gap-[2px]">
        <div
          className="flex min-w-0 items-baseline gap-[8px]"
          data-badge-align={badgeAlignOf(name)}
        >
          <span className={NAME_CLASS}>{name}</span>
          <UserStatusSymbol
            username={user.username}
            isBetaTester={isBeta}
            size={STATUS_SIZE}
          />
          {user.isAdmin ? (
            <span className={ADMIN_BADGE_CLASS}>
              {t("settings.account.admin_badge")}
            </span>
          ) : null}
          <AirBadges badges={badges} className={BADGES_CLASS} />
        </div>
        <RollText
          value={details}
          className="truncate text-body text-text-secondary"
        />
      </div>
    </div>
  );
}
