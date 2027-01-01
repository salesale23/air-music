import { useState } from "react";
import { useTweenedNumber } from "@/shared/hooks";
import { UsageOverview } from "@/shared/ui";
import { useTranslation } from "@/languages";
import { formatStorageBytes } from "@/shared/utils/cacheManager";
import { cn } from "@/shared/lib";

const GIGABYTE = 1024 * 1024 * 1024;
const LOW_DISK_BYTES = 2 * GIGABYTE;
const MUSIC_SWATCH = "bg-text-primary";
const CACHE_SWATCH = "bg-text-tertiary/60";

interface SongEstimate {
  limitBytes: number;
  count: number;
}

/** rounds a song count so the size hint stays readable at any limit */
export function estimateSongs(limitBytes: number, songBytes: number): number {
  const count = limitBytes / songBytes;
  if (count >= 1000) return Math.round(count / 100) * 100;
  if (count >= 100) return Math.round(count / 10) * 10;
  return Math.max(1, Math.round(count));
}

/** how many songs fit in the limit; recalculates only when the limit itself changes */
export function useSongEstimate(limitBytes: number, songBytes: number): number {
  const [estimate, setEstimate] = useState<SongEstimate>(() => ({
    limitBytes,
    count: estimateSongs(limitBytes, songBytes),
  }));
  if (estimate.limitBytes === limitBytes) return estimate.count;
  const next: SongEstimate = {
    limitBytes,
    count: estimateSongs(limitBytes, songBytes),
  };
  setEstimate(next);
  return next.count;
}

export { SMOOTH_EASE, useTweenedNumber } from "@/shared/hooks";

/** free space reads in whole gigabytes from 1 GB up, otherwise in the usual size units */
function formatFreeSpace(bytes: number): string {
  if (bytes >= GIGABYTE) return `${Math.round(bytes / GIGABYTE)} GB`;
  return formatStorageBytes(bytes);
}

export function StorageOverview({
  musicBytes,
  cacheBytes,
  freeBytes,
}: {
  musicBytes: number;
  cacheBytes: number;
  freeBytes?: number;
}) {
  const { t } = useTranslation();
  const tweenedTotal = useTweenedNumber(musicBytes + cacheBytes);
  const [value, unit] = formatStorageBytes(Math.round(tweenedTotal)).split(" ");
  const lowDisk = freeBytes !== undefined && freeBytes < LOW_DISK_BYTES;
  const meta =
    freeBytes !== undefined ? (
      <span
        className={cn(
          "text-body tabular-nums",
          lowDisk ? "text-amber-500" : "text-text-tertiary",
        )}
      >
        {t("settings.storage.free_on_disk", {
          size: formatFreeSpace(freeBytes),
        })}
      </span>
    ) : null;
  const segments = [
    {
      key: "music",
      value: musicBytes,
      swatch: MUSIC_SWATCH,
      label: `${t("settings.storage.music_title")} ${formatStorageBytes(musicBytes)}`,
    },
    {
      key: "cache",
      value: cacheBytes,
      swatch: CACHE_SWATCH,
      label: `${t("settings.storage.cache_title")} ${formatStorageBytes(cacheBytes)}`,
    },
  ];

  return (
    <UsageOverview value={value} unit={unit} meta={meta} segments={segments} />
  );
}
