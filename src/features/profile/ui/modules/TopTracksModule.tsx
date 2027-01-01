import { useTranslation as useTr } from "@/languages";
import { formatListenedTime as listenedText } from "../../lib/formatProfileStats";
import type {
  ProfileRange as Range,
  ProfileTrack as Track,
} from "../../model/types";
import { cn as cx } from "@/shared/lib";
import {
  MODULE_TRACK_LIST_CLASS as TRACK_LIST_CLASS,
  ModuleCard as TrackCardShell,
  RangedTitle as PeriodTitle,
  TrackModuleRow as TrackRow,
} from "./ModuleCard";

const MAX_TOP_TRACKS = 5;

const RANK_POSITION_CLASS =
  "w-3.5 shrink-0 text-center text-body font-[500] tabular-nums";
const TOTAL_TIME_CLASS =
  "shrink-0 text-xl font-[600] tracking-[-0.04em] text-text-primary/80";
const FIRST_RANK_TONE = "text-text-primary";
const REST_RANK_TONE = "text-text-tertiary";

interface TopTracksModuleProps {
  tracks: Track[];
  listenedMs: number;
  range?: Range;
}

/** first place stands out; the remaining ranks stay quiet */
function rankTone(rank: number): string {
  return rank === 1 ? FIRST_RANK_TONE : REST_RANK_TONE;
}

export function TopTracksModule({
  tracks,
  listenedMs,
  range,
}: TopTracksModuleProps) {
  const { t: tr } = useTr();
  const top = tracks.slice(0, MAX_TOP_TRACKS);

  return (
    <TrackCardShell
      title={<PeriodTitle title={tr("profile.top_tracks")} range={range} />}
      action={
        <span className={TOTAL_TIME_CLASS}>{listenedText(listenedMs, tr)}</span>
      }
    >
      <ol className={TRACK_LIST_CLASS}>
        {top.map((track, index) => (
          <TrackRow
            key={index}
            track={track}
            queue={tracks}
            leading={
              <span className={cx(RANK_POSITION_CLASS, rankTone(index + 1))}>
                {index + 1}
              </span>
            }
          />
        ))}
      </ol>
    </TrackCardShell>
  );
}
