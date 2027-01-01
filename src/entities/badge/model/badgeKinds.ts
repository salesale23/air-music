export type BadgeKind =
  | "owner"
  | "team"
  | "designer"
  | "moderator"
  | "contributor"
  | "creator"
  | "patron"
  | "booster"
  | "beta";

// Discord role ids paired with the badge kind each one grants.
const ROLE_BADGES: ReadonlyArray<readonly [string, BadgeKind]> = [
  ["1560561961870163998", "owner"],
  ["1560628322482917447", "team"],
  ["1561775877165944954", "designer"],
  ["1560561964541939752", "moderator"],
  ["1560932561130102854", "contributor"],
  ["1570062178797752413", "creator"],
  ["1568231018966548521", "patron"],
  ["1560792864647155732", "booster"],
  ["1562543285069680691", "beta"],
];

const KIND_BY_ROLE_ID = new Map<string, BadgeKind>(ROLE_BADGES);

export function badgeKindOf(roleId: string): BadgeKind | null {
  return KIND_BY_ROLE_ID.get(roleId) ?? null;
}
