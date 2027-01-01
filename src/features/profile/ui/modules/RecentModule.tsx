import { useTranslation as useTr } from "@/languages";
import { formatPlayedAgo as playedAgo } from "../../lib/formatProfileStats";
import type { ProfileRecentTrack as RecentTrack } from "../../model/types";
import {
  MODULE_TRACK_LIST_CLASS as TRACK_LIST_CLASS,
  ModuleCard as RecentCardShell,
  TrackModuleRow as RecentRow,
} from "./ModuleCard";

const MAX_RECENT = 5;
const AGO_TEXT = "shrink-0 text-body text-text-tertiary";

interface RecentModuleProps {
  tracks: RecentTrack[];
}

export function RecentModule({ tracks }: RecentModuleProps) {
  const { t: tr } = useTr();
  const shown = tracks.slice(0, MAX_RECENT);

  return (
    <RecentCardShell title={tr("profile.recent")}>
      <ol className={TRACK_LIST_CLASS}>
        {shown.map((track, index) => (
          <RecentRow
            key={index}
            track={track}
            queue={tracks}
            trailing={
              <span className={AGO_TEXT}>{playedAgo(track.playedAt, tr)}</span>
            }
          />
        ))}
      </ol>
    </RecentCardShell>
  );
}
