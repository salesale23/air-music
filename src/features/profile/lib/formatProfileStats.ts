type Translate = (
  key: string,
  vars?: Record<string, string | number>,
) => string;

const MS_PER_MINUTE = 60000;

function wholeMinutes(ms: number): number {
  return Math.floor(ms / MS_PER_MINUTE);
}

export function formatListenedTime(ms: number, t: Translate): string {
  const total = wholeMinutes(ms);
  const hours = Math.floor(total / 60);
  if (hours === 0) return t("profile.listened_minutes", { minutes: total });
  return t("profile.listened_time", { hours, minutes: total % 60 });
}

export function formatPlaylistMeta(
  trackCount: number,
  durationMs: number,
  t: Translate,
): string {
  const total = wholeMinutes(durationMs);
  const hours = Math.floor(total / 60);
  const span =
    hours > 0
      ? `${hours} ${t("playlist.hr")} ${total % 60} ${t("playlist.min")}`
      : `${total} ${t("playlist.min")}`;
  return `${t("profile.tracks", { count: trackCount })} · ${span}`;
}

export function formatPlayedAgo(playedAt: number, t: Translate): string {
  const elapsedMinutes = Math.max(
    1,
    Math.floor((Date.now() - playedAt) / MS_PER_MINUTE),
  );
  if (elapsedMinutes < 60) {
    return t("profile.minutes_ago", { count: elapsedMinutes });
  }
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) {
    return t("profile.hours_ago", { count: elapsedHours });
  }
  return t("profile.days_ago", { count: Math.floor(elapsedHours / 24) });
}

export function formatMonth(month: string, locale: string): string {
  const firstDay = new Date(`${month}-01T00:00:00Z`);
  if (Number.isNaN(firstDay.getTime())) return month;
  const longName = new Intl.DateTimeFormat(locale, {
    month: "long",
    timeZone: "UTC",
  }).format(firstDay);
  return longName.charAt(0).toLocaleUpperCase(locale) + longName.slice(1);
}

export function weekdayLabels(locale: string): string[] {
  const shortName = new Intl.DateTimeFormat(locale, { weekday: "short" });
  // 2024-01-01 fell on a Monday, so this walks Monday through Sunday.
  const days: string[] = [];
  for (let offset = 0; offset < 7; offset++) {
    days.push(shortName.format(new Date(2024, 0, 1 + offset)));
  }
  return days;
}

export function formatFriendsSince(
  since: string | undefined,
  locale: string,
): string | null {
  if (!since) return null;
  const joined = new Date(since);
  if (Number.isNaN(joined.getTime())) return null;
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(joined);
}
