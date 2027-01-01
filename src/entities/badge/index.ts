// Badge feature surface: artwork, role kinds, alignment rules and status symbols.
import { AirBadge, AirBadges } from "./ui/AirBadge";
import { badgeKindOf, type BadgeKind } from "./model/badgeKinds";
import { badgeAlignOf, type BadgeAlign } from "./model/badgeAlign";
import {
  WarningSymbol,
  OwnerSymbol,
  BetaTesterSymbol,
  UserStatusSymbol,
  WARNING_TOOLTIP_KEY,
} from "./ui/StatusSymbols";

export {
  AirBadge,
  AirBadges,
  badgeKindOf,
  badgeAlignOf,
  WarningSymbol,
  OwnerSymbol,
  BetaTesterSymbol,
  UserStatusSymbol,
  WARNING_TOOLTIP_KEY,
};
export type { BadgeKind, BadgeAlign };
