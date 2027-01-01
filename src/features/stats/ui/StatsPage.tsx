import { usePlayerStore } from "@/features/player/store/playerStore";
import { useTranslation } from "@/languages";
import { cn } from "@/shared/lib";
import { CARD_SUBTITLE_CLASS, PAGE_SCROLL_PLAIN_CLASS } from "@/shared/ui";
import CoverImage from "@/features/covers/ui/CoverImage";
import { getStatsSnapshot, useStatsSnapshot } from "../store/statsStore";

function formatListeningTime(
  totalMs: number,
  t: (key: string, vars?: Record<string, string | number>) => string,
): string {
  const totalSec = Math.floor(Math.max(0, totalMs) / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) return t("stats.hoursMinutes", { hours, minutes });
  if (minutes > 0) return t("stats.minutesSeconds", { minutes, seconds });
  return t("stats.secondsOnly", { seconds });
}

interface TrackRowBodyProps {
  title: string;
  artists: string;
  coverUrl: string;
  badge: string;
}

interface TrackRowProps extends TrackRowBodyProps {
  onPlay?: () => void;
}

const ROW_CLASS =
  "flex w-full items-center gap-3 rounded-control p-2 text-left transition-colors hover:bg-fill focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-brand cursor-pointer";

function TrackRowBody({ title, artists, coverUrl, badge }: TrackRowBodyProps) {
  return (
    <>
      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-control bg-bg-elevated">
        {coverUrl ? (
          <CoverImage
            src={coverUrl}
            alt=""
            fill
            sizes="48px"
            className="object-cover select-none"
            draggable={false}
            unoptimized
          />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body font-medium text-text-primary">
          {title}
        </p>
        <p className={CARD_SUBTITLE_CLASS}>{artists}</p>
      </div>
      <span className="shrink-0 rounded-full bg-fill px-2.5 py-1 text-caption text-text-secondary">
        {badge}
      </span>
    </>
  );
}

function TrackRow({ title, artists, coverUrl, badge, onPlay }: TrackRowProps) {
  const body = (
    <TrackRowBody
      title={title}
      artists={artists}
      coverUrl={coverUrl}
      badge={badge}
    />
  );
  if (onPlay) {
    return (
      <button type="button" onClick={onPlay} className={ROW_CLASS}>
        {body}
      </button>
    );
  }
  return <div className={ROW_CLASS}>{body}</div>;
}

interface StatCardProps {
  card: { label: string; value: string };
  index: number;
}

function StatCard({ card, index }: StatCardProps) {
  return (
    <div
      data-stats-card={index}
      className={cn(
        "rounded-[16px] border border-border-primary bg-bg-elevated p-[20px]",
      )}
    >
      <p className="text-caption text-text-tertiary">{card.label}</p>
      <p className="mt-[8px] text-[28px] leading-8 font-semibold text-text-primary truncate">
        {card.value}
      </p>
    </div>
  );
}

interface RankingSectionProps {
  heading: string;
  emptyText: string;
  entries: any[];
  badgeFor: (entry: any) => string;
  onPlay: (trackId: string) => void;
}

function RankingSection({
  heading,
  emptyText,
  entries,
  badgeFor,
  onPlay,
}: RankingSectionProps) {
  return (
    <section
      aria-label={heading}
      className="rounded-[16px] border border-border-primary bg-bg-surface p-[16px]"
    >
      <h2 className="text-lg font-semibold text-text-primary px-[8px] pb-[8px]">
        {heading}
      </h2>
      {entries.length === 0 ? (
        <p className="px-[8px] py-[16px] text-body text-text-secondary">
          {emptyText}
        </p>
      ) : (
        <div className="flex flex-col">
          {entries.map((entry) => (
            <TrackRow
              key={entry.trackId}
              title={entry.title}
              artists={entry.artists}
              coverUrl={entry.coverUrl}
              badge={badgeFor(entry)}
              onPlay={() => onPlay(entry.trackId)}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default function StatsPage() {
  const { t } = useTranslation();
  const snapshot = useStatsSnapshot();
  const currentTrackId = usePlayerStore(
    (state) => state.currentTrack?.id ?? null,
  );
  void currentTrackId;
  void getStatsSnapshot;

  const cards = [
    {
      label: t("stats.totalListeningTime"),
      value: formatListeningTime(snapshot.totalPlayedMs, t),
    },
    { label: t("stats.appOpens"), value: String(snapshot.appOpens) },
    {
      label: t("stats.topSongsCount"),
      value: String(
        snapshot.topSongs.length > 0 ? snapshot.topSongs[0]!.countedPlays : 0,
      ),
    },
  ];

  const playTrack = (trackId: string) => {
    const player = usePlayerStore.getState();
    const known = [...snapshot.topSongs, ...snapshot.topReplayed].find(
      (entry) => entry.trackId === trackId,
    );
    if (!known) return;
    const queued = player.queue.find((entry) => entry.id === trackId);
    const current =
      player.currentTrack?.id === trackId ? player.currentTrack : null;
    const track = queued ?? current;
    if (!track) return;
    player.dispatch({
      type: "PLAY_REQUESTED",
      track,
      queue: player.queue.length ? player.queue : [track],
    });
  };

  const topSongs = snapshot.topSongs.slice(0, 10);

  return (
    <div className={PAGE_SCROLL_PLAIN_CLASS} data-overlay-scrollbar>
      <div className="px-[24px] pt-[24px] pb-[24px] max-w-[960px] mx-auto w-full">
        <header className="mb-[24px]">
          <h1 className="text-2xl font-semibold text-text-primary">
            {t("stats.title")}
          </h1>
          <p className="mt-[4px] text-body text-text-secondary max-w-[560px]">
            {t("stats.subtitle")}
          </p>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-[12px] mb-[24px]">
          {cards.map((card, index) => (
            <StatCard key={card.label} card={card} index={index} />
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-[16px]">
          <RankingSection
            heading={t("stats.topSongs")}
            emptyText={t("stats.empty")}
            entries={topSongs}
            badgeFor={(entry) =>
              t("stats.plays", { count: entry.countedPlays })
            }
            onPlay={playTrack}
          />
          <RankingSection
            heading={t("stats.topReplayed")}
            emptyText={t("stats.emptyReplays")}
            entries={snapshot.topReplayed}
            badgeFor={(entry) => t("stats.replays", { count: entry.replays })}
            onPlay={playTrack}
          />
        </div>

        {!snapshot.hasData ? (
          <p className="mt-[16px] rounded-[16px] border border-border-primary bg-bg-elevated px-[20px] py-[16px] text-body text-text-secondary">
            {t("stats.noDataYet")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
