import { LuTrash2 } from "react-icons/lu";
import { useTranslation } from "@/languages";
import { formatTrackLength } from "@/shared/utils/formatTime";
import { SongCard } from "@/features/player";
import type {
  SharedAirSnapshot,
  SharedAirTrack,
} from "@/../electron/shared-air-protocol";
import { fromSharedAirTrack } from "../lib/sharedAirTracks";
import SharedAirAddedBy from "./SharedAirAddedBy";

interface SharedAirGuestQueueProps {
  snapshot: SharedAirSnapshot | null;
  memberId: string;
  onRemove: (itemId: string) => void;
}

const SECTION_CLASS =
  "px-[8px] pb-[2px] pt-[8px] text-caption font-[600] uppercase tracking-[0.06em] text-text-tertiary";

function durationOf(track: SharedAirTrack): string | undefined {
  return track.durationMs && track.durationMs > 0
    ? formatTrackLength(track.durationMs)
    : undefined;
}

/**
 * What a guest sees in the queue drawer: the host's now-playing song and the
 * songs up next, with "Added by" on guest songs and a remove button on their own.
 */
export default function SharedAirGuestQueue({
  snapshot,
  memberId,
  onRemove,
}: SharedAirGuestQueueProps) {
  const { t } = useTranslation();

  if (!snapshot) {
    return (
      <div className="flex h-full items-center justify-center px-[16px] text-center text-text-tertiary text-label">
        {t("shared_air.guest_waiting")}
      </div>
    );
  }

  if (!snapshot.current && snapshot.upNext.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-[16px] text-center text-text-tertiary text-label">
        {t("shared_air.shared_queue_empty")}
      </div>
    );
  }

  const currentTrack = snapshot.current;
  const current = currentTrack ? fromSharedAirTrack(currentTrack) : null;

  return (
    <div className="flex flex-col gap-[2px]">
      {current && currentTrack ? (
        <>
          <div className={SECTION_CLASS}>{t("shared_air.now_playing")}</div>
          <SongCard
            id={current.id}
            title={current.title}
            artists={current.artists}
            artistId={current.artistId}
            artistList={current.artistList}
            explicit={current.explicit}
            coverUrl={current.coverUrl}
            duration={durationOf(currentTrack)}
            imageShape="square"
            className="p-[8px] rounded-item bg-bg-elevated ring-1 ring-accent-brand/60"
            trailingAction={
              <span className="shrink-0 text-caption font-[500] text-accent-brand-text">
                {snapshot.playing
                  ? t("shared_air.playing")
                  : t("shared_air.paused")}
              </span>
            }
          />
        </>
      ) : null}

      {snapshot.upNext.length > 0 ? (
        <>
          <div className={SECTION_CLASS}>{t("shared_air.up_next")}</div>
          {snapshot.upNext.map((item, index) => {
            const track = fromSharedAirTrack(item.track);
            const mine =
              item.itemId !== null &&
              item.addedBy !== null &&
              item.addedBy.memberId === memberId;
            const artists = track.artists;
            return (
              <SongCard
                key={item.itemId ?? `row-${index}-${item.track.id}`}
                id={track.id}
                title={track.title}
                artists={artists}
                artistId={track.artistId}
                artistList={track.artistList}
                explicit={track.explicit}
                coverUrl={track.coverUrl}
                duration={durationOf(item.track)}
                imageShape="square"
                className="p-[8px] rounded-item bg-transparent hover:bg-fill-subtle"
                subtitle={
                  item.addedBy ? (
                    <SharedAirAddedBy
                      artists={artists}
                      addedBy={item.addedBy.name}
                    />
                  ) : undefined
                }
                trailingAction={
                  mine && item.itemId ? (
                    <button
                      type="button"
                      aria-label={t("shared_air.remove_song")}
                      onClick={() => onRemove(item.itemId as string)}
                      className="flex size-[24px] shrink-0 cursor-pointer items-center justify-center rounded-control border-0 bg-transparent p-0 text-text-tertiary transition-colors duration-150 hover:text-text-primary active:scale-[0.94]"
                    >
                      <LuTrash2 size={15} />
                    </button>
                  ) : undefined
                }
              />
            );
          })}
        </>
      ) : null}
    </div>
  );
}
