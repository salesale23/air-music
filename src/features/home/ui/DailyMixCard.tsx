import { memo } from "react";
import CoverImage from "@/features/covers/ui/CoverImage";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import type { DailyMix } from "../hooks/useDailyMixes";
import { useDailyMixActions } from "../hooks/useDailyMixActions";

export interface DailyMixCardProps {
  mix: DailyMix;
}

const CARD_CLASS =
  "group flex min-w-0 cursor-pointer flex-col gap-gutter-sm rounded-rd-md outline-none transition-transform duration-300 ease-rd-enter hover:-translate-y-1 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-rd-accent";
const COVER_CLASS =
  "relative aspect-square w-full overflow-hidden rounded-rd-md border border-rd-outline-variant bg-rd-surface-container transition-shadow duration-300 ease-rd-enter group-hover:shadow-[0_20px_38px_-22px_rgba(6,5,13,0.55)]";
const COVER_IMG_CLASS =
  "object-cover transition-transform duration-300 ease-rd-enter group-hover:scale-105";
const FALLBACK_CLASS =
  "flex h-full w-full items-center justify-center text-rd-on-surface-variant";
const META_CLASS = "flex min-w-0 flex-col";
const TITLE_CLASS =
  "truncate font-rd-display text-rd-title-md text-rd-on-surface";
const ARTISTS_CLASS =
  "truncate font-rd-display text-rd-body-md text-rd-on-surface-variant";

function DailyMixCard({ mix }: DailyMixCardProps) {
  const {
    menuItems,
    menuOpen,
    setMenuOpen,
    menuPosition,
    setMenuPosition,
    handleContextMenu,
    handleClick,
  } = useDailyMixActions(mix);

  const subtitleText = mix.clusterArtists.join(", ");

  return (
    <div
      role="button"
      tabIndex={0}
      className={CARD_CLASS}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        handleClick();
      }}
    >
      <div className={COVER_CLASS}>
        {mix.coverUrl ? (
          <CoverImage
            src={mix.coverUrl}
            alt={mix.title}
            fill
            sizes="(min-width: 1024px) 20vw, (min-width: 640px) 25vw, 50vw"
            className={COVER_IMG_CLASS}
            draggable={false}
            unoptimized
          />
        ) : (
          <span className={FALLBACK_CLASS}>
            <RdIcon name="queue_music" size={32} />
          </span>
        )}
      </div>

      <div className={META_CLASS}>
        <span className={TITLE_CLASS}>{mix.title}</span>
        {subtitleText ? (
          <span className={ARTISTS_CLASS}>{subtitleText}</span>
        ) : null}
      </div>

      {menuItems.length > 0 && (
        <DropdownMenu
          trigger={<span />}
          items={menuItems}
          open={menuOpen}
          onOpenChange={(isOpen) => {
            setMenuOpen(isOpen);
            if (!isOpen) setMenuPosition(null);
          }}
          position={menuPosition}
        />
      )}
    </div>
  );
}

export default memo(DailyMixCard);
