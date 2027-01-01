import { formatTrackLength } from "@/shared/utils/formatTime";

type Translate = (
  key: string,
  vars?: Record<string, string | number>,
) => string;

function durationParts(ms: number): { minutes: number; seconds: number } {
  return {
    minutes: Math.floor(ms / 60000),
    seconds: Math.floor((ms % 60000) / 1000),
  };
}

export function formatTrackDuration(durationMs: number): string | undefined {
  return durationMs ? formatTrackLength(durationMs) : undefined;
}

export function formatTotalDuration(totalMs: number, t: Translate): string {
  const totalMinutes = Math.floor(totalMs / 60000);
  if (totalMinutes > 60) {
    return `${Math.floor(totalMinutes / 60)} ${t("playlist.hr")} ${totalMinutes % 60} ${t("playlist.min")}`;
  }
  const { seconds } = durationParts(totalMs);
  return `${totalMinutes} ${t("playlist.min")} ${seconds} ${t("playlist.sec")}`;
}
