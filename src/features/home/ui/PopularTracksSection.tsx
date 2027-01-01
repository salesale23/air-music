import { formatArtists } from "@/shared/api/track";
import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "@/languages";
import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import { useContextMenu } from "@/shared/hooks";
import {
  collectionPath,
  collectionPreviewState,
} from "@/features/collection/lib/collectionPreview";
import { prefetchCollection } from "@/features/collection/hooks/useCollection";
import { playerEngine } from "@/features/player";
import { runTrackDoubleClick } from "@/features/player/engine/doubleClickTrack";
import { useSongMenuItems } from "@/features/player/hooks/useSongMenuItems";
import { usePlayerStore } from "@/features/player/store/playerStore";
import { formatTrackLength } from "@/shared/utils/formatTime";
import { useToast } from "@/shared/ui";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import ArtistLink from "@/features/artist/ui/ArtistLink";
import CoverImage from "@/features/covers/ui/CoverImage";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import type { PopularItem } from "../hooks/usePopularTracks";
import SectionHeading, { HomeSection } from "./SectionHeading";

export interface PopularTracksSectionProps {
  /** Two-digit section number from the home page. */
  number: string;
  title: string;
  items: PopularItem[];
  /** Keeps the grid to two rows of four. */
  limit?: number;
  first?: boolean;
}

type CardMenuItems = ReturnType<typeof useSongMenuItems>;

/** Right-click menu state for a tile. */
function useCardMenu(menuItems: CardMenuItems) {
  const contextMenu = useContextMenu(menuItems.length > 0);
  return {
    menuItems,
    menuOpen: contextMenu.open,
    menuPosition: contextMenu.position,
    handleContextMenu: contextMenu.onContextMenu,
    handleMenuOpenChange: contextMenu.onOpenChange,
  };
}

const GRID_CLASS =
  "grid grid-cols-1 items-stretch gap-gutter-md sm:grid-cols-2 lg:grid-cols-4";
const CARD_CLASS =
  "group flex h-full cursor-pointer flex-col gap-gutter-sm rounded-rd-lg border border-rd-outline-variant bg-rd-surface-low p-gutter-md transition-[background-color,translate,box-shadow] duration-300 ease-rd-enter hover:-translate-y-1 hover:bg-rd-surface-container hover:shadow-[0_22px_44px_-26px_rgba(6,5,13,0.55)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const COVER_IMG_CLASS =
  "object-cover transition-transform duration-300 ease-rd-enter group-hover:scale-105";
const COVER_CLASS =
  "relative aspect-square w-full overflow-hidden rounded-rd-md bg-rd-surface-high";
const FALLBACK_CLASS =
  "flex h-full w-full items-center justify-center text-rd-on-surface-variant";
const HEAD_CLASS = "flex min-w-0 flex-col gap-gutter-xs";
const TITLE_CLASS =
  "m-0 truncate font-rd-display text-rd-title-md text-rd-on-surface";
const ARTIST_CLASS =
  "m-0 flex min-w-0 items-center gap-gutter-xs truncate font-rd-display text-rd-body-md text-rd-on-surface-variant";
const ARTIST_LINK = "min-w-0 truncate text-rd-on-surface-variant hover:text-rd-on-surface";
const META_CLASS =
  "m-0 mt-auto font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant";
const CLICK_DELAY_MS = 200;

interface TileFrameProps {
  coverUrl?: string;
  title: string;
  fallbackIcon: string;
  subtitle: ReactNode;
  meta?: string;
  onPointerDown?: () => void;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  onContextMenu?: (event: React.MouseEvent) => void;
  menu: ReturnType<typeof useCardMenu>;
}

function TileFrame({
  coverUrl,
  title,
  fallbackIcon,
  subtitle,
  meta,
  onPointerDown,
  onClick,
  onContextMenu,
  menu,
}: TileFrameProps) {
  return (
    <article
      role="button"
      tabIndex={0}
      className={CARD_CLASS}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.currentTarget.click();
      }}
    >
      <div className={COVER_CLASS}>
        {coverUrl ? (
          <CoverImage
            src={coverUrl}
            alt={title}
            fill
            sizes="(min-width: 1024px) 22vw, (min-width: 640px) 45vw, 92vw"
            className={COVER_IMG_CLASS}
            draggable={false}
            unoptimized
          />
        ) : (
          <span className={FALLBACK_CLASS}>
            <RdIcon name={fallbackIcon} size={32} />
          </span>
        )}
      </div>
      <header className={HEAD_CLASS}>
        <h3 className={TITLE_CLASS}>{title}</h3>
        <p className={ARTIST_CLASS}>{subtitle}</p>
      </header>
      {meta ? <p className={META_CLASS}>{meta}</p> : null}
      {menu.menuItems.length > 0 ? (
        <DropdownMenu
          trigger={<span />}
          items={menu.menuItems}
          open={menu.menuOpen}
          onOpenChange={menu.handleMenuOpenChange}
          position={menu.menuPosition}
        />
      ) : null}
    </article>
  );
}

function TrackTile({ item }: { item: PopularItem & { type: "track" } }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const doubleClickBehavior = usePlayerStore(
    (state) => state.trackDoubleClickBehavior,
  );
  const track = item.item;
  const artistLine = formatArtists(track.artists as never);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const menu = useCardMenu(
    useSongMenuItems({
      id: track.id,
      title: track.title,
      artists: artistLine,
      artistId: track.artistId,
      artistList: track.artistList,
      coverUrl: track.coverUrl,
      durationMs: track.durationMs,
      searchType: "track",
    }),
  );

  useEffect(
    () => () => {
      if (clickTimer.current) clearTimeout(clickTimer.current);
    },
    [],
  );

  const playThisTrack = useCallback(() => {
    void playerEngine.playTrack(
      track,
      [track],
      `${track.title} Radio`,
      track.coverUrl,
    );
  }, [track]);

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
      playThisTrack,
      toast,
      t,
    );
  }, [doubleClickBehavior, track, artistLine, playThisTrack, toast, t]);

  const onClick = (event: React.MouseEvent<HTMLElement>) => {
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
      playThisTrack();
    }, CLICK_DELAY_MS);
  };

  return (
    <TileFrame
      coverUrl={track.coverUrl}
      title={track.title}
      fallbackIcon="music_note"
      subtitle={
        track.artistId ? (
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
        )
      }
      meta={
        track.durationMs ? formatTrackLength(track.durationMs) : undefined
      }
      onClick={onClick}
      onContextMenu={menu.handleContextMenu}
      menu={menu}
    />
  );
}

function AlbumTile({ item }: { item: PopularItem & { type: "album" } }) {
  const { t } = useTranslation();
  const navigate = useStableNavigate();
  const album = item.item;
  const menu = useCardMenu(
    useSongMenuItems({
      id: album.id,
      title: album.title,
      artists: album.artist,
      coverUrl: album.coverUrl,
      searchType: "album",
    }),
  );

  const openAlbum = () => {
    navigate(
      collectionPath("album", album.id),
      collectionPreviewState({
        coverUrl: album.coverUrl,
        title: album.title,
        subtitle: album.artist,
      }),
    );
  };

  return (
    <TileFrame
      coverUrl={album.coverUrl}
      title={album.title}
      fallbackIcon="album"
      subtitle={
        <ArtistLink
          name={album.artist}
          artistList={album.artistList}
          className={ARTIST_LINK}
        />
      }
      meta={
        album.totalTracks > 0
          ? `${album.totalTracks} ${t("library.tracks")}`
          : undefined
      }
      onPointerDown={() => prefetchCollection("album", album.id)}
      onClick={openAlbum}
      onContextMenu={menu.handleContextMenu}
      menu={menu}
    />
  );
}

function PlaylistTile({
  item,
}: {
  item: PopularItem & { type: "playlist" };
}) {
  const navigate = useStableNavigate();
  const playlist = item.item;
  const menu = useCardMenu(
    useSongMenuItems({
      id: playlist.id,
      title: playlist.title,
      artists: playlist.owner,
      coverUrl: playlist.coverUrl,
      searchType: "playlist",
    }),
  );

  const openPlaylist = () => {
    navigate(
      collectionPath("playlist", playlist.id),
      collectionPreviewState({
        coverUrl: playlist.coverUrl,
        title: playlist.title,
        subtitle: playlist.owner,
      }),
    );
  };

  return (
    <TileFrame
      coverUrl={playlist.coverUrl}
      title={playlist.title}
      fallbackIcon="queue_music"
      subtitle={playlist.owner}
      onPointerDown={() => prefetchCollection("playlist", playlist.id)}
      onClick={openPlaylist}
      onContextMenu={menu.handleContextMenu}
      menu={menu}
    />
  );
}

function PopularTracksSection({
  number,
  title,
  items,
  limit = 8,
  first,
}: PopularTracksSectionProps) {
  const { t } = useTranslation();

  if (items.length === 0) return null;

  return (
    <HomeSection first={first}>
      <SectionHeading number={number} title={title} />
      <div className={GRID_CLASS}>
        {items.slice(0, limit).map((item, index) => {
          const key = `${item.type}-${item.item.id}-${index}`;
          switch (item.type) {
            case "track":
              return <TrackTile key={key} item={item} />;
            case "album":
              return <AlbumTile key={key} item={item} />;
            case "playlist":
              return <PlaylistTile key={key} item={item} />;
          }
        })}
      </div>
    </HomeSection>
  );
}

export default memo(PopularTracksSection);
