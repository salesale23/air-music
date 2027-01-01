import { memo, useEffect, useMemo, useState } from "react";
import { LuArrowUpNarrowWide } from "react-icons/lu";
import Button from "@/shared/ui/Button";
import {
  DropdownMenu,
  HERO_BUTTON_CLASS,
  HERO_GLASS_BUTTON_CLASS,
} from "@/shared/ui";
import { useTranslation } from "@/languages";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";

/** rd skin trigger button (Album / Playlist detail toolbar). */
const RD_SORT_BUTTON_CLASS =
  "inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rd-outline-variant bg-rd-surface-container text-rd-on-surface transition-[background-color,transform] duration-150 hover:bg-rd-surface-high active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent disabled:pointer-events-none disabled:cursor-default disabled:opacity-40";

export type TrackSortOption =
  "default" | "added" | "title" | "duration" | "popularity";

export const TRACK_SORT_OPTIONS: TrackSortOption[] = [
  "default",
  "added",
  "title",
  "duration",
  "popularity",
];

interface SortableTrack {
  title: string;
  durationMs: number;
  playCount: number;
  addedAt?: string;
}

function addedTime(track: SortableTrack): number {
  const time = track.addedAt ? Date.parse(track.addedAt) : NaN;
  return Number.isNaN(time) ? -Infinity : time;
}

function hasAddedDates(tracks: SortableTrack[]): boolean {
  return tracks.some((track) => !Number.isNaN(Date.parse(track.addedAt ?? "")));
}

export function sortOptionsFor(tracks: SortableTrack[]): TrackSortOption[] {
  if (hasAddedDates(tracks)) return [...TRACK_SORT_OPTIONS];
  return TRACK_SORT_OPTIONS.filter((option) => option !== "added");
}

/** orders two songs for one option; 0 means they tie on that option */
function compareTracks(
  a: SortableTrack,
  b: SortableTrack,
  option: TrackSortOption,
): number {
  if (option === "title") {
    return a.title.localeCompare(b.title, undefined, {
      sensitivity: "base",
      numeric: true,
    });
  }
  if (option === "duration") {
    return (a.durationMs || 0) - (b.durationMs || 0);
  }
  if (option === "added") {
    const aTime = addedTime(a);
    const bTime = addedTime(b);
    if (aTime === bTime) return 0;
    return bTime > aTime ? 1 : -1;
  }
  if (option === "popularity") {
    return (b.playCount || 0) - (a.playCount || 0);
  }
  return 0;
}

/** Stable sort; "default" keeps the source order untouched. */
export function sortTracks<T extends SortableTrack>(
  tracks: T[],
  option: TrackSortOption,
): T[] {
  if (option === "default") return tracks;
  const rows = tracks.map((track, index) => ({ track, index }));
  rows.sort((left, right) => {
    const diff = compareTracks(left.track, right.track, option);
    return diff !== 0 ? diff : left.index - right.index;
  });
  return rows.map((row) => row.track);
}

export interface TrackSortState<T> {
  option: TrackSortOption;
  options: TrackSortOption[];
  setOption: (option: TrackSortOption) => void;
  sorted: T[];
}

/** Sort state for a track list; resets to "default" when `key` changes (another playlist/album). */
export function useTrackSort<T extends SortableTrack>(
  tracks: T[],
  key: string | null | undefined,
): TrackSortState<T> {
  const [option, setOption] = useState<TrackSortOption>("default");

  useEffect(() => {
    setOption("default");
  }, [key]);

  const sorted = useMemo(() => sortTracks(tracks, option), [tracks, option]);
  const options = useMemo(() => sortOptionsFor(tracks), [tracks]);

  return { option, options, setOption, sorted };
}

interface TrackSortMenuProps {
  sort: TrackSortState<unknown>;
  disabled?: boolean;
  /** "rd" renders the round icon trigger used by the redesign collection page */
  variant?: "default" | "rd";
}

export const TrackSortMenu = memo(function TrackSortMenu({
  sort,
  disabled,
  variant = "default",
}: TrackSortMenuProps) {
  const { t } = useTranslation();

  const labelFor = (option: TrackSortOption): string => {
    if (option === "added") return t("track_sort.added");
    if (option === "title") return t("track_sort.title");
    if (option === "duration") return t("track_sort.duration");
    if (option === "popularity") return t("track_sort.popularity");
    return t("track_sort.default");
  };

  return (
    <DropdownMenu
      align="end"
      trigger={
        variant === "rd" ? (
          <button
            type="button"
            disabled={disabled}
            className={RD_SORT_BUTTON_CLASS}
            title={t("track_sort.label")}
            aria-label={t("track_sort.label")}
          >
            <RdIcon name="sort" size={20} />
          </button>
        ) : (
          <Button
            variant="secondary"
            disabled={disabled}
            className={`${HERO_BUTTON_CLASS} ${HERO_GLASS_BUTTON_CLASS} !w-[52px] !p-0 text-text-primary`}
            title={t("track_sort.label")}
            aria-label={t("track_sort.label")}
          >
            <LuArrowUpNarrowWide size={18} />
          </Button>
        )
      }
      items={sort.options.map((option) => ({
        id: option,
        label: labelFor(option),
        active: sort.option === option,
        onClick: () => sort.setOption(option),
      }))}
    />
  );
});

export default TrackSortMenu;
