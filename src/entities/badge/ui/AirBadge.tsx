import { cn } from "@/shared/lib";
import type { ProfileBadge } from "@/shared/contracts";
import {
  badgeKindOf as resolveBadgeKind,
  type BadgeKind,
} from "../model/badgeKinds";
import betaDark from "./icons/beta.svg";
import betaLight from "./icons/beta-light.svg";
import boosterDark from "./icons/booster.svg";
import boosterLight from "./icons/booster-light.svg";
import contributorDark from "./icons/contributor.svg";
import contributorLight from "./icons/contributor-light.svg";
import creatorDark from "./icons/creator.svg";
import creatorLight from "./icons/creator-light.svg";
import designerDark from "./icons/designer.svg";
import designerLight from "./icons/designer-light.svg";
import moderatorDark from "./icons/moderator.svg";
import moderatorLight from "./icons/moderator-light.svg";
import ownerDark from "./icons/owner.svg";
import ownerLight from "./icons/owner-light.svg";
import patronDark from "./icons/patron.svg";
import patronLight from "./icons/patron-light.svg";
import roleDark from "./icons/role.svg";
import roleLight from "./icons/role-light.svg";
import teamDark from "./icons/team.svg";
import teamLight from "./icons/team-light.svg";
import "./badges.css";

/*
 * Discord-style role badges: each role has one gradient glyph, rendered as a
 * filled image so repeated badges never clash. Roles without a dedicated glyph
 * fall back to the sparkles drawing. Every badge ships a dark and a light
 * variant (darker colours for light backgrounds, since pastels wash out on
 * white) and badges.css picks the matching one for the active theme.
 */
type BadgeGlyphs = { dark: string; light: string };

const BADGE_ICONS: Record<BadgeKind | "role", BadgeGlyphs> = {
  owner: { dark: ownerDark, light: ownerLight },
  team: { dark: teamDark, light: teamLight },
  designer: { dark: designerDark, light: designerLight },
  moderator: { dark: moderatorDark, light: moderatorLight },
  contributor: { dark: contributorDark, light: contributorLight },
  creator: { dark: creatorDark, light: creatorLight },
  patron: { dark: patronDark, light: patronLight },
  booster: { dark: boosterDark, light: boosterLight },
  beta: { dark: betaDark, light: betaLight },
  role: { dark: roleDark, light: roleLight },
};

interface AirBadgeProps {
  badge: ProfileBadge;
  /** px; leave it out inside a fitted strip to follow the text's cap height */
  size?: number;
  className?: string;
}

function badgeClassNames(badgeKind: BadgeKind | null, extra?: string) {
  return cn(
    "air-badge",
    badgeKind ? `air-badge--${badgeKind}` : "air-badge--role",
    extra,
  );
}

function badgeSizeStyle(size: number | undefined) {
  return size
    ? ({ "--badge-size": `${size}px` } as React.CSSProperties)
    : undefined;
}

export function AirBadge({ badge, size, className }: AirBadgeProps) {
  const badgeKind = resolveBadgeKind(badge.id);
  const glyphs = BADGE_ICONS[badgeKind ?? "role"];

  return (
    <span
      data-tooltip={badge.name}
      aria-label={badge.name}
      role="img"
      className={badgeClassNames(badgeKind, className)}
      style={badgeSizeStyle(size)}
    >
      <img
        className="air-badge__light"
        src={glyphs.light}
        alt=""
        draggable={false}
      />
      <img
        className="air-badge__dark"
        src={glyphs.dark}
        alt=""
        draggable={false}
      />
    </span>
  );
}

interface AirBadgesProps {
  badges: ProfileBadge[];
  /**
   * px per badge. Leave it out to make the strip exactly as tall as the
   * capitals of the text beside it: give the strip that text's font through
   * `className` and it sizes itself in `cap` units.
   */
  size?: number;
  className?: string;
}

export function AirBadges({ badges, size, className }: AirBadgesProps) {
  if (badges.length === 0) return null;

  return (
    <span className={cn("air-badges", !size && "air-badges--fit", className)}>
      {badges.map((entry) => (
        <AirBadge key={entry.id} badge={entry} size={size} />
      ))}
    </span>
  );
}
