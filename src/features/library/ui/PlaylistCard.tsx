import { Link } from "react-router-dom";
import { memo, type ReactNode } from "react";
import { useContextMenu } from "@/shared/hooks";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import type { DropdownMenuItem } from "@/shared/ui/DropdownMenu";
import type { PlaylistVariant } from "../types";
import CoverImage from "@/features/covers/ui/CoverImage";
import { CoverMosaic } from "@/features/covers/ui/CoverMosaic";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import {
  LIB_CARD_CLASS,
  LIB_COVER_CLASS,
  LIB_COVER_IMG_HOVER_CLASS,
  LIB_FALLBACK_ICON_CLASS,
  LIB_MENU_ANCHOR_CLASS,
  LIB_SUBTITLE_MONO_CLASS,
  LIB_TEXT_STACK_CLASS,
  LIB_TITLE_CLASS,
} from "./libraryRdClasses";

export interface PlaylistCardProps {
  title: string;
  author: string;
  imageUrl: string;
  coverUrls?: string[];
  variant?: PlaylistVariant;
  href?: string;
  linkState?: unknown;
  onPointerDown?: () => void;
  onClick?: () => void;
  badge?: ReactNode;
  className?: string;
  menuItems?: DropdownMenuItem[];
}

const COVER_SIZES =
  "(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1024px) 25vw, 16vw";
const MUTE_DRAG = (event: { preventDefault: () => void }) =>
  event.preventDefault();

export function CoverCollage({
  urls,
  title,
  className = "",
}: {
  urls: string[];
  title: string;
  className?: string;
}) {
  const count = Math.min(urls.length, 4);

  if (count === 1) {
    return (
      <CoverImage
        src={urls[0]}
        alt={title}
        fill
        sizes={COVER_SIZES}
        className={`${LIB_COVER_IMG_HOVER_CLASS} ${className}`}
        draggable={false}
        unoptimized
      />
    );
  }

  return (
    <CoverMosaic
      urls={urls.slice(0, count)}
      title={title}
      sizes="(max-width: 768px) 25vw, 12vw"
      imageClassName={LIB_COVER_IMG_HOVER_CLASS}
      className={className}
    />
  );
}

function PlaylistCard({
  title,
  author,
  imageUrl,
  coverUrls,
  href,
  linkState,
  onPointerDown,
  onClick,
  badge,
  className = "",
  menuItems,
}: PlaylistCardProps) {
  const contextMenu = useContextMenu(
    Boolean(menuItems && menuItems.length > 0),
  );

  const effectiveUrls =
    coverUrls && coverUrls.length > 0 ? coverUrls : imageUrl ? [imageUrl] : [];
  const hasCollage = effectiveUrls.length >= 2;

  // Playlists, performers and albums all use the same square cover tile.
  const cardContent = (
    <>
      <div className={`${LIB_COVER_CLASS} flex items-center justify-center`}>
        {effectiveUrls.length > 0 ? (
          hasCollage ? (
            <CoverCollage urls={effectiveUrls} title={title} />
          ) : (
            <CoverImage
              src={effectiveUrls[0]}
              alt={title}
              fill
              sizes={COVER_SIZES}
              className={LIB_COVER_IMG_HOVER_CLASS}
              draggable={false}
              unoptimized
            />
          )
        ) : (
          <RdIcon
            name="playlist_play"
            size={36}
            className={LIB_FALLBACK_ICON_CLASS}
          />
        )}
      </div>
      <div className={LIB_TEXT_STACK_CLASS}>
        <span className={LIB_TITLE_CLASS} title={title}>
          {title}
        </span>
        <span className={LIB_SUBTITLE_MONO_CLASS}>
          {badge}
          <span className="truncate">{author}</span>
        </span>
      </div>
    </>
  );

  // Out of flow: the inline menu anchor must not add a text line under the card.
  const menu =
    menuItems && menuItems.length > 0 ? (
      <div className={LIB_MENU_ANCHOR_CLASS}>
        <DropdownMenu
          trigger={<span />}
          items={menuItems}
          open={contextMenu.open}
          onOpenChange={contextMenu.onOpenChange}
          position={contextMenu.position}
        />
      </div>
    ) : null;

  if (href) {
    return (
      <div onContextMenu={contextMenu.onContextMenu} className="relative min-w-0">
        <Link
          to={href}
          state={linkState}
          onPointerDown={onPointerDown}
          className={`${LIB_CARD_CLASS} ${className}`}
          draggable={false}
          onDragStart={MUTE_DRAG}
        >
          {cardContent}
        </Link>
        {menu}
      </div>
    );
  }

  if (onClick) {
    return (
      <div onContextMenu={contextMenu.onContextMenu} className="relative min-w-0">
        <button
          type="button"
          onClick={onClick}
          className={`${LIB_CARD_CLASS} w-full border-0 bg-transparent p-0 ${className}`}
          draggable={false}
          onDragStart={MUTE_DRAG}
        >
          {cardContent}
        </button>
        {menu}
      </div>
    );
  }

  return (
    <div onContextMenu={contextMenu.onContextMenu} className="relative min-w-0">
      <div
        className={`${LIB_CARD_CLASS} ${className}`}
        draggable={false}
        onDragStart={MUTE_DRAG}
      >
        {cardContent}
      </div>
      {menu}
    </div>
  );
}

export default memo(PlaylistCard);
