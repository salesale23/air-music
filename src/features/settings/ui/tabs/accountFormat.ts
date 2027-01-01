import type { AccountSession } from "@/shared/api";

type Device = AccountSession["device"];
type DeviceOs = NonNullable<Device["os"]>;

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const MONTH_DAYS = 30;

const FULL_OS_NAMES: Record<DeviceOs, string> = {
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  ios: "iOS",
  android: "Android",
};

const SHORT_OS_NAMES: Record<DeviceOs, string> = {
  windows: "Windows",
  macos: "Mac",
  linux: "Linux",
  ios: "iPhone",
  android: "Android",
};

/** what the device was running the app (or the site) on */
function clientLabel(device: Device): string | null | undefined {
  if (device.client === "desktop") {
    return ["Air", device.appVersion].filter(Boolean).join(" ");
  }
  return device.browser;
}

export function deviceTitle(device: Device, unknown: string): string {
  const os = device.os ? FULL_OS_NAMES[device.os] : undefined;
  const parts = [os, clientLabel(device)].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : unknown;
}

export function deviceShortName(device: Device, unknown: string): string {
  if (device.client === "browser" && device.browser) return device.browser;
  return device.os ? SHORT_OS_NAMES[device.os] : unknown;
}

export function formatMonth(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    month: "long",
    year: "numeric",
  });
}

export function formatDay(
  iso: string,
  locale: string,
  now = new Date(),
): string {
  const date = new Date(iso);
  const options: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "long",
  };
  // the year is only worth showing once it is no longer the current one
  if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return date.toLocaleDateString(locale, options);
}

export function formatAgo(
  iso: string,
  locale: string,
  now = Date.now(),
): string {
  const elapsed = Math.max(0, now - Date.parse(iso));
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (elapsed < HOUR_MS) {
    const minutes = Math.max(1, Math.round(elapsed / MINUTE_MS));
    return relative.format(-minutes, "minute");
  }
  if (elapsed < DAY_MS) {
    return relative.format(-Math.round(elapsed / HOUR_MS), "hour");
  }
  if (elapsed < MONTH_DAYS * DAY_MS) {
    return relative.format(-Math.round(elapsed / DAY_MS), "day");
  }
  return formatDay(iso, locale, new Date(now));
}
