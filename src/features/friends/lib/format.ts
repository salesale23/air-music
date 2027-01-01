import type { FriendPerson } from "../model/types";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const YEAR_MS = 365 * DAY_MS;

/** breakpoints measuring how long ago something happened ("time ago"): unit, upper age, and unit length */
const AGO_BREAKPOINTS: ReadonlyArray<
  [Intl.RelativeTimeFormatUnit, number, number]
> = [
  ["minute", HOUR_MS, MINUTE_MS],
  ["hour", DAY_MS, HOUR_MS],
  ["day", 7 * DAY_MS, DAY_MS],
  ["week", 30 * DAY_MS, 7 * DAY_MS],
  ["month", YEAR_MS, 30 * DAY_MS],
];

export function formatAgo(
  iso: string,
  locale: string,
  justNow: string,
  now = Date.now(),
): string {
  const stamp = Date.parse(iso);
  if (Number.isNaN(stamp)) return "";
  const age = Math.max(0, now - stamp);
  if (age < MINUTE_MS) return justNow;

  const relative = new Intl.RelativeTimeFormat(locale, {
    style: "short",
    numeric: "auto",
  });
  for (const [unit, limit, span] of AGO_BREAKPOINTS) {
    if (age >= limit) continue;
    return relative.format(-Math.floor(age / span), unit);
  }
  return relative.format(-Math.floor(age / YEAR_MS), "year");
}

export function formatSinceMonth(
  iso: string,
  locale: string,
  now = new Date(),
): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";

  const monthFormatter = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const parts = monthFormatter.formatToParts(when);
  let month = "";
  let year = "";
  const monthPart = parts.find((part) => part.type === "month");
  const yearPart = parts.find((part) => part.type === "year");
  if (monthPart) month = monthPart.value;
  if (yearPart) year = yearPart.value;
  if (when.getFullYear() === now.getFullYear()) return month;
  return `${month} ${year}`;
}

export function matchesQuery(person: FriendPerson, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") return true;
  const fields = [person.displayName, person.username];
  return fields.some((field) => {
    if (!field) return false;
    return field.toLocaleLowerCase().includes(needle);
  });
}
