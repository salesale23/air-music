import { memo, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "@/languages";
import { useToast } from "@/shared/ui";
import { useContextMenu } from "@/shared/hooks";
import { formatArtists } from "@/shared/api/track";
import { formatTrackLength } from "@/shared/utils/formatTime";
import type { Track } from "@/shared/types";
import CoverImage from "@/features/covers/ui/CoverImage";
import ArtistLink from "@/features/artist/ui/ArtistLink";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { playerEngine } from "@/features/player";
import { useSongMenuItems } from "@/features/player/hooks/useSongMenuItems";
import { runTrackDoubleClick } from "@/features/player/engine/doubleClickTrack";
import { usePlayerStore } from "@/features/player/store/playerStore";
import type { PopularItem } from "../hooks/usePopularTracks";
import SectionHeading, { HomeSection } from "./SectionHeading";

export interface TrendingCardsProps {
  /** Two-digit section number from the home page. */
  number: string;
  title: string;
  items: PopularItem[];
  /** Keeps the row to one line of cards. */
  limit?: number;
  first?: boolean;
}

interface TrendingCardProps {
  track: Track;
  onPlay: () => void;
}

const GRID_CLASS =
  "grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4";
const CARD_CLASS =
  "group flex h-full cursor-pointer flex-col gap-gutter-sm rounded-rd-lg border border-rd-outline-variant bg-rd-surface-low p-gutter-md transition-[background-color,translate,box-shadow] duration-300 ease-rd-enter hover:-translate-y-1 hover:bg-rd-surface-container hover:shadow-[0_22px_44px_-26px_rgba(6,5,13,0.55)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const COVER_CLASS =
  "relative aspect-square w-full overflow-hidden rounded-rd-md bg-rd-surface-high";
const COVER_IMG_CLASS =
  "object-cover transition-transform duration-300 ease-rd-enter group-hover:scale-105";
const FALLBACK_CLASS =
  "flex h-full w-full items-center justify-center text-rd-on-surface-variant";
const HEAD_CLASS = "flex min-w-0 flex-col gap-gutter-xs";
const TITLE_CLASS =
  "m-0 truncate font-rd-display text-rd-title-md text-rd-on-surface";
const ARTIST_CLASS =
  "m-0 truncate font-rd-display text-rd-body-md text-rd-on-surface-variant";
const ARTIST_LINK = "text-rd-on-surface-variant hover:text-rd-on-surface";
const META_CLASS =
  "m-0 mt-auto font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant";
const CLICK_DELAY_MS = 200;

function TrendingCard({ track, onPlay }: TrendingCardProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const doubleClickBehavior = usePlayerStore(
    (state) => state.trackDoubleClickBehavior,
  );
  const artistLine = formatArtists(track.artists as never);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const menuItems = useSongMenuItems({
    id: track.id,
    title: track.title,
    artists: artistLine,
    artistId: track.artistId,
    artistList: track.artistList,
    coverUrl: track.coverUrl,
    durationMs: track.durationMs,
    searchType: "track",
  });
  const menu = useContextMenu(menuItems.length > 0);

  useEffect(
    () => () => {
      if (clickTimer.current) clearTimeout(clickTimer.current);
    },
    [],
  );

  const onDoubleClick = useCallback(() => {
    runTrackDoubleClick(
      doubleClickBehavior,
      {
        id: track.id,
        title: track.title,
        artists: artistLine,
        artistId: track.artistId,
        artistList: track.artistList,
        coverUrl: track.coverUrl,
        durationMs: track.durationMs ?? 0,
        playCount: track.playCount ?? 0,
      },
      onPlay,
      toast,
      t,
    );
  }, [doubleClickBehavior, track, artistLine, onPlay, toast, t]);

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    if (event.detail >= 2) {
      if (clickTimer.current) {
        clearTimeout(clickTimer.current);
        clickTimer.current = null;
      }
      onDoubleClick();
      return;
    }
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      onPlay();
    }, CLICK_DELAY_MS);
  };

  return (
    <article
      role="button"
      tabIndex={0}
      className={CARD_CLASS}
      onClick={handleClick}
      onContextMenu={menu.onContextMenu}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onPlay();
      }}
    >
      <div className={COVER_CLASS}>
        {track.coverUrl ? (
          <CoverImage
            src={track.coverUrl}
            alt={track.title}
            fill
            sizes="(min-width: 1024px) 22vw, (min-width: 640px) 45vw, 92vw"
            className={COVER_IMG_CLASS}
            draggable={false}
            unoptimized
          />
        ) : (
          <span className={FALLBACK_CLASS}>
            <RdIcon name="music_note" size={32} />
          </span>
        )}
      </div>
      <header className={HEAD_CLASS}>
        <h3 className={TITLE_CLASS}>{track.title}</h3>
        <p className={ARTIST_CLASS}>
          {track.artistId ? (
            <span onClick={(event) => event.stopPropagation()}>
              <ArtistLink
                name={artistLine}
                artistId={track.artistId}
                artistList={track.artistList}
                className={ARTIST_LINK}
              />
            </span>
          ) : (
            artistLine
          )}
        </p>
      </header>
      {track.durationMs ? (
        <p className={META_CLASS}>{formatTrackLength(track.durationMs)}</p>
      ) : null}
      {menuItems.length > 0 ? (
        <DropdownMenu
          trigger={<span />}
          items={menuItems}
          open={menu.open}
          onOpenChange={menu.onOpenChange}
          position={menu.position}
        />
      ) : null}
    </article>
  );
}

function TrendingCards({
  number,
  title,
  items,
  limit = 8,
  first,
}: TrendingCardsProps) {
  const tracks = items
    .filter((entry): entry is PopularItem & { type: "track" } => {
      return entry.type === "track" && Boolean(entry.item.id);
    })
    .slice(0, limit)
    .map((entry) => entry.item);

  if (tracks.length === 0) return null;

  return (
    <HomeSection first={first}>
      <SectionHeading number={number} title={title} />
      <div className={GRID_CLASS}>
        {tracks.map((track, index) => (
          <TrendingCard
            key={`${track.id}-${index}`}
            track={track}
            onPlay={() => void playerEngine.startRadioStation(track)}
          />
        ))}
      </div>
    </HomeSection>
  );
}

export default memo(TrendingCards);
