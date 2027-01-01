import { useCallback } from "react";
import { useLocation } from "react-router-dom";
import { useIsTrackLiked, useToggleTrackLike } from "@/features/library/hooks";
import { ArtistAvatar, ArtistLink } from "@/features/artist";
import { isLocalTrackId } from "@/shared/media/local";
import { useTranslation } from "@/languages";
import { ScrollableText } from "@/shared/ui";
import ExplicitBadge from "@/shared/ui/ExplicitBadge";
import { usePlayerStore } from "../store/playerStore";
import { cn } from "@/shared/lib";
import { formatArtists } from "@/shared/api/track";
import { HeartFill, HeartLine } from "@mingcute/react";
import { motion } from "framer-motion";

interface FullscreenTrackInfoProps {
  onClose?: () => void;
}

// rd tokens: headline-lg title over a body-md "Artist · Album" row with the round like button beside it
const ROW_CLASS = "flex w-full items-center gap-[12px]";
const TEXT_STACK_CLASS = "flex min-w-0 flex-1 flex-col gap-[4px]";
const TITLE_CLASS =
  "font-montserrat m-0 text-[28px] leading-[34px] font-[700] tracking-[-0.4px] text-rd-on-surface";
const SUBTITLE_ROW_CLASS =
  "font-montserrat m-0 flex min-w-0 items-center gap-[6px] text-[14px] leading-[20px] font-[500] text-rd-on-surface-variant";
const ALBUM_DOT_CLASS = "shrink-0 opacity-60";
const ALBUM_TITLE_CLASS = "min-w-0 truncate";
const LIKE_BUTTON_CLASS =
  "relative inline-flex h-[40px] w-[40px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-rd-outline-variant bg-rd-surface-container transition-colors duration-200 ease-out hover:bg-rd-surface-high active:scale-[0.92]";
const LIKE_ON_CLASS = "text-rd-accent";
const LIKE_OFF_CLASS =
  "text-rd-on-surface-variant hover:text-rd-on-surface";

export function FullscreenTrackInfo({ onClose }: FullscreenTrackInfoProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const track = usePlayerStore((s) => s.currentTrack);

  const isLocal = isLocalTrackId(track?.id);
  const isLiked = useIsTrackLiked(track?.id);
  const toggleLike = useToggleTrackLike();
  const albumTitle = track?.album?.title?.trim() ?? "";

  const handleLikeToggle = useCallback(() => {
    if (!track) return;
    toggleLike(track.id);
  }, [track, toggleLike]);

  return (
    <div className={ROW_CLASS}>
      <div className={TEXT_STACK_CLASS}>
        <ScrollableText
          text={track?.title || ""}
          className={TITLE_CLASS}
        />
        <p className={SUBTITLE_ROW_CLASS}>
          {track?.explicit && (
            <ExplicitBadge size="lg" tone="onDark" className="-translate-y-px shrink-0" />
          )}
          {!isLocal && (
            <ArtistAvatar
              artistId={track?.artistId}
              artistList={track?.artistList}
              size={18}
              className="-translate-y-px shrink-0"
            />
          )}
          <ArtistLink
            name={track ? formatArtists(track.artists as never) : ""}
            artistId={track?.artistId}
            artistList={track?.artistList}
            plain={isLocal}
            onNavigate={() => {
              if (location.pathname !== "/player") onClose?.();
            }}
            className="min-w-0 truncate text-rd-on-surface-variant"
          />
          {albumTitle && (
            <>
              <span aria-hidden="true" className={ALBUM_DOT_CLASS}>
                ·
              </span>
              <span className={ALBUM_TITLE_CLASS}>{albumTitle}</span>
            </>
          )}
        </p>
      </div>

      {!isLocal && (
        <button
          type="button"
          aria-label={isLiked ? t("common.unlike") : t("common.like")}
          aria-pressed={isLiked}
          onClick={handleLikeToggle}
          className={cn(LIKE_BUTTON_CLASS, isLiked ? LIKE_ON_CLASS : LIKE_OFF_CLASS)}
        >
          <motion.span
            initial={false}
            animate={{ scale: isLiked ? [0.6, 1.18, 1] : 1 }}
            transition={{ duration: 0.32, ease: "easeOut" }}
            className="inline-flex"
          >
            {isLiked ? <HeartFill size={20} /> : <HeartLine size={20} />}
          </motion.span>
        </button>
      )}
    </div>
  );
}
