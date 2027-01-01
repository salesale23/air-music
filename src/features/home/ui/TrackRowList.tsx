import { memo, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "@/languages";
import { useToast } from "@/shared/ui";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import CoverImage from "@/features/covers/ui/CoverImage";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { useContextMenu } from "@/shared/hooks";
import { formatArtists } from "@/shared/api/track";
import { formatTrackLength } from "@/shared/utils/formatTime";
import type { Track } from "@/shared/types";
import ArtistLink from "@/features/artist/ui/ArtistLink";
import { useSongMenuItems } from "@/features/player/hooks/useSongMenuItems";
import { runTrackDoubleClick } from "@/features/player/engine/doubleClickTrack";
import { usePlayerStore } from "@/features/player/store/playerStore";
import SectionHeading, { HomeSection } from "./SectionHeading";

export interface TrackRowListProps {
  /** Two-digit section number from the home page. */
  number: string;
  title: string;
  tracks: Track[];
  /** Starts one track the way the section defines it (for example a radio). */
  onPlayTrack: (track: Track) => void;
  /** Plays the whole list in order; the action link is hidden without it. */
  onPlayAll?: (tracks: Track[], listTitle: string) => void;
  first?: boolean;
}

interface TrackRowProps {
  track: Track;
  index: number;
  onPlay: () => void;
}

const GRID_CLASS =
  "grid grid-cols-1 gap-x-gutter-lg gap-y-gutter-xs md:grid-cols-2 lg:grid-cols-3";
const ROW_CLASS =
  "group flex cursor-pointer items-center justify-between gap-gutter-md rounded-rd-md border border-transparent p-gutter-sm transition-[background-color,border-color,translate] duration-200 ease-rd-enter hover:translate-x-1 hover:border-rd-outline-variant hover:bg-rd-surface-low motion-reduce:transition-none motion-reduce:hover:translate-x-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const ROW_LEAD = "flex min-w-0 items-center gap-gutter-sm";
const ROW_INDEX =
  "w-5 shrink-0 font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant";
const ROW_COVER =
  "relative h-11 w-11 shrink-0 overflow-hidden rounded-rd-sm border border-rd-outline-variant bg-rd-surface-high";
const ROW_FALLBACK =
  "flex h-full w-full items-center justify-center text-rd-on-surface-variant";
const ROW_TEXT = "min-w-0";
const ROW_TITLE =
  "m-0 truncate font-rd-display text-rd-title-md text-rd-on-surface";
const ROW_ARTIST =
  "m-0 truncate font-rd-display text-rd-body-md text-rd-on-surface-variant";
const ROW_ARTIST_LINK = "text-rd-on-surface-variant hover:text-rd-on-surface";
const ROW_END = "flex shrink-0 items-center gap-gutter-sm";
const ROW_TIME =
  "font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant";
const MENU_HOST = "relative inline-flex";
const MENU_BUTTON =
  "inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-rd-on-surface-variant transition-colors duration-150 hover:bg-rd-surface-high hover:text-rd-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const CLICK_DELAY_MS = 200;

/** One numbered row: index, cover, title/artist, length and the song menu. */
function TrackRow({ track, index, onPlay }: TrackRowProps) {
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

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-row-menu]")) return;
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
    <div
      role="button"
      tabIndex={0}
      className={ROW_CLASS}
      onClick={handleClick}
      onContextMenu={menu.onContextMenu}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onPlay();
      }}
    >
      <div className={ROW_LEAD}>
        <span className={ROW_INDEX}>{String(index + 1).padStart(2, "0")}</span>
        <div className={ROW_COVER}>
          {track.coverUrl ? (
            <CoverImage
              src={track.coverUrl}
              alt={track.title}
              fill
              sizes="44px"
              className="object-cover transition-transform duration-300 ease-rd-enter group-hover:scale-110"
              draggable={false}
              unoptimized
            />
          ) : (
            <span className={ROW_FALLBACK}>
              <RdIcon name="music_note" size={18} />
            </span>
          )}
        </div>
        <div className={ROW_TEXT}>
          <p className={ROW_TITLE}>{track.title}</p>
          <p className={ROW_ARTIST}>
            {track.artistId ? (
              <ArtistLink
                name={artistLine}
                artistId={track.artistId}
                artistList={track.artistList}
                className={ROW_ARTIST_LINK}
              />
            ) : (
              artistLine
            )}
          </p>
        </div>
      </div>

      <div className={ROW_END}>
        {track.durationMs ? (
          <span className={ROW_TIME}>
            {formatTrackLength(track.durationMs)}
          </span>
        ) : null}
        {menuItems.length > 0 ? (
          <span
            data-row-menu
            data-no-window-drag
            className={MENU_HOST}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu
              trigger={
                <button
                  type="button"
                  aria-label={t("common.more_options")}
                  aria-haspopup="menu"
                  className={MENU_BUTTON}
                >
                  <RdIcon name="more_vert" size={18} />
                </button>
              }
              items={menuItems}
              open={menu.open}
              onOpenChange={menu.onOpenChange}
              position={menu.position}
              align="end"
            />
          </span>
        ) : null}
      </div>
    </div>
  );
}

function TrackRowList({
  number,
  title,
  tracks,
  onPlayTrack,
  onPlayAll,
  first,
}: TrackRowListProps) {
  const { t } = useTranslation();

  if (tracks.length === 0) return null;

  return (
    <HomeSection first={first}>
      <SectionHeading
        number={number}
        title={title}
        actionLabel={onPlayAll ? t("common.play_all") : undefined}
        onAction={onPlayAll ? () => onPlayAll(tracks, title) : undefined}
      />
      <div className={GRID_CLASS}>
        {tracks.map((track, index) => (
          <TrackRow
            key={`${track.id}-${index}`}
            track={track}
            index={index}
            onPlay={() => onPlayTrack(track)}
          />
        ))}
      </div>
    </HomeSection>
  );
}

export default memo(TrackRowList);
