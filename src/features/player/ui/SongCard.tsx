import { memo, useEffect, useRef, useState } from "react";
import { More2Fill, RepeatFill } from "@mingcute/react";
import DropdownMenu from "@/shared/ui/DropdownMenu";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { CARD_META_GROUP_CLASS } from "@/shared/ui/cardClasses";
import type { DropdownMenuItem } from "@/shared/ui/DropdownMenu";
import { useTranslation } from "@/languages";
import { ArtistLink } from "@/features/artist";
import HighlightedText from "@/shared/ui/HighlightedText";
import ExplicitBadge from "@/shared/ui/ExplicitBadge";
import SourceBadge from "@/shared/ui/SourceBadge";
import CoverImage from "@/features/covers/ui/CoverImage";
import { isCoverReady } from "@/features/covers/lib/coverArt";
import type { TrackArtist } from "@/shared/types";
import { formatArtists } from "@/shared/api/track";
import { cn } from "@/shared/lib";

export interface SongCardProps {
  id?: string;
  title: string;
  artists?: string | TrackArtist[];
  artistId?: string;
  artistList?: TrackArtist[];
  artistsClickable?: boolean;
  coverUrl: string;
  className?: string;
  onPlay?: () => void;
  onDoubleClick?: () => void;
  duration?: string;
  releaseDate?: string;
  /** replaces the artists of the second line (artist pages: featured artists and plays) */
  subtitle?: React.ReactNode;
  explicit?: boolean;
  imageShape?: "square" | "circle";
  trackNumber?: number;
  repostedBy?: string;
  menuItems?: DropdownMenuItem[];
  menuOpen?: boolean;
  onMenuOpenChange?: (open: boolean) => void;
  menuPosition?: { x: number; y: number } | null;
  onContextMenu?: (e: React.MouseEvent) => void;
  onNavigate?: () => void;
  compact?: boolean;
  icon?: React.ReactNode;
  showReorderHandle?: boolean;
  onGrabStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  /** search query whose matches get marked in the title */
  highlight?: string;
  hideArtists?: boolean;
  trailingAction?: React.ReactNode;
  showSource?: boolean;
  sources?: string[];
  /**
   * "rd" is the redesign look used by the Album / Playlist detail screen:
   * index number (or 40px cover), optional E bracket, title, mono duration and
   * a three-dot menu inside a rounded surface-low panel. "default" (the
   * original row) stays untouched for every other screen.
   */
  variant?: "default" | "rd";
  /** rd variant only: this row is the track that is playing right now */
  active?: boolean;
  /**
   * rd variant only, queue rows: tighter cover gap, 4 px cover corners and the
   * playing row lights up its title and duration in the accent colour
   */
  queueRow?: boolean;
}

type CardVariant = "compact" | "list" | "plain" | "rd";
type CardLayoutSizes = [string, string, string, string, string];

function sizesFor(variant: CardVariant): CardLayoutSizes {
  if (variant === "compact") {
    return [
      "h-[40px] w-[40px]",
      "text-label",
      "text-caption",
      "gap-[12px]",
      "p-[6px]",
    ];
  }
  if (variant === "list") {
    return [
      "h-[36px] w-[48px]",
      "text-[16px]",
      "text-title",
      "gap-[16px]",
      "px-[8px] py-[4px]",
    ];
  }
  return [
    "h-[48px] w-[48px]",
    "text-[16px]",
    "text-title",
    "gap-[16px]",
    "p-[8px]",
  ];
}

const DRAG_BLOCKERS = [
  "button",
  "a",
  "[role='menuitem']",
  "[data-prevent-drag]",
];

const META_TEXT_CLASS = "text-label text-text-tertiary";
const REPOST_ROW_CLASS =
  "flex items-center gap-[4px] text-text-tertiary text-body";
const SUBTITLE_WRAP_CLASS = "flex min-w-0 items-center truncate";
const ARTIST_LINK_CLASS = "text-text-secondary";
const ARTIST_PLAIN_CLASS = "truncate select-none";
const TITLE_ROW_CLASS = "flex items-center gap-[8px]";
const TITLE_STACK_CLASS = "min-w-0 flex flex-col gap-[2px]";
const EXPLICIT_LEAD_CLASS = "-mr-[2px] shrink-0";
const EXPLICIT_TRAIL_CLASS = "mr-[6px] shrink-0";
const MENU_BUTTON_CLASS =
  "flex cursor-pointer items-center justify-center rounded-control border-0 bg-transparent p-0 text-text-tertiary transition-colors duration-150 ease-out hover:text-text-primary active:scale-[0.96]";

function airDragActive(): boolean {
  return typeof window !== "undefined" && Boolean(window.__airWasDragging);
}

function MetaText({ children }: { children: React.ReactNode }) {
  return (
    <span className={META_TEXT_CLASS} style={{ fontWeight: 400 }}>
      {children}
    </span>
  );
}

function SongCard({
  id,
  title,
  artists,
  artistId,
  artistList,
  artistsClickable: clickableArtists = true,
  coverUrl,
  className,
  onPlay,
  onDoubleClick,
  duration,
  releaseDate,
  subtitle,
  explicit: isExplicit = false,
  imageShape: shape = "square",
  trackNumber,
  repostedBy,
  menuItems,
  menuOpen,
  onMenuOpenChange,
  menuPosition,
  onContextMenu,
  onNavigate,
  compact: isCompact = false,
  icon,
  onGrabStart,
  highlight,
  hideArtists: suppressArtists = false,
  trailingAction,
  showSource: displaySource = false,
  sources,
  variant: rowVariant = "default",
  active = false,
  queueRow = false,
}: SongCardProps) {
  const { t: tr } = useTranslation();
  const artistLine = formatArtists(artists as never);
  const [coverLoaded, setCoverLoaded] = useState(() => isCoverReady(coverUrl));
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setCoverLoaded(isCoverReady(coverUrl));
  }, [coverUrl]);

  const variant: CardVariant = isCompact
    ? "compact"
    : suppressArtists
      ? "list"
      : "plain";
  const isRdRow = rowVariant === "rd";
  const [imageBoxClass, titleClass, artistClass, gapClass, padClass] =
    sizesFor(variant);

  const handleClick = (e: React.MouseEvent) => {
    if (airDragActive()) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (!onPlay) return;
    if (!onDoubleClick) {
      onPlay();
      return;
    }

    const detail = (e as React.MouseEvent<HTMLDivElement>).detail;
    if (detail >= 2) {
      if (clickTimer.current) {
        clearTimeout(clickTimer.current);
        clickTimer.current = null;
      }
      onDoubleClick();
      return;
    }

    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      if (airDragActive()) return;
      onPlay();
    }, 200);
  };

  const interactionProps = {
    onClick: handleClick,
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (clickTimer.current) {
        clearTimeout(clickTimer.current);
        clickTimer.current = null;
      }
      if (e.clientY <= 32) return;
      if (!onGrabStart) return;
      const target = e.target as HTMLElement;
      if (DRAG_BLOCKERS.some((selector) => target.closest(selector))) {
        return;
      }
      onGrabStart(e);
    },
    onContextMenu,
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (!onPlay) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onPlay();
      }
    },
    role: onPlay ? "button" : undefined,
    tabIndex: onPlay ? 0 : undefined,
  };

  if (isRdRow) {
    const queueAccent = queueRow && active;
    const rdCoverRound =
      shape === "circle" ? "rounded-full" : queueRow ? "rounded-rd-sm" : "rounded-rd";
    return (
      <div
        {...interactionProps}
        data-track-active={active ? "true" : undefined}
        className={cn(
          "group flex w-full min-w-0 items-center justify-between gap-gutter-md rounded-rd-md px-gutter-md py-[9px] outline-none transition-colors duration-150 ease-out",
          onPlay
            ? "cursor-pointer hover:bg-rd-surface-container focus-visible:bg-rd-surface-container"
            : "",
          active ? "bg-rd-surface-container" : "",
          className,
        )}
      >
        <div
          className={cn(
            "flex min-w-0 items-center",
            queueRow ? "gap-gutter-sm" : "gap-gutter-md",
          )}
        >
          {trackNumber !== undefined ? (
            <span
              className={cn(
                "w-6 shrink-0 text-right font-rd-mono text-rd-mono-sm tabular-nums",
                active ? "text-rd-accent" : "text-rd-on-surface-variant",
              )}
            >
              {String(trackNumber).padStart(2, "0")}
            </span>
          ) : (
            <div
              className={cn(
                "relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden border border-rd-outline-variant bg-rd-surface-container",
                rdCoverRound,
              )}
            >
              {icon ? (
                icon
              ) : (
                <CoverImage
                  key={coverUrl}
                  src={coverUrl}
                  alt={title}
                  fill
                  sizes="40px"
                  placeholder="empty"
                  onLoadStart={() => setCoverLoaded(isCoverReady(coverUrl))}
                  onLoad={() => setCoverLoaded(true)}
                  className={`pointer-events-none object-cover transition-opacity duration-300 ${
                    coverLoaded ? "opacity-100" : "opacity-0"
                  }`}
                  draggable={false}
                />
              )}
            </div>
          )}

          <div className="flex min-w-0 flex-col gap-[2px]">
            <div className="flex min-w-0 items-center gap-gutter-sm">
              {isExplicit && (
                <span
                  aria-label={tr("badges.explicit")}
                  title={tr("badges.explicit")}
                  className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-rd-sm bg-rd-surface-highest font-rd-mono text-rd-label-sm text-rd-on-surface-variant"
                >
                  E
                </span>
              )}
              <h3
                className={`m-0 min-w-0 truncate font-rd-display text-rd-title-md ${
                  queueAccent ? "text-rd-accent" : "text-rd-on-surface"
                }`}
              >
                {highlight ? (
                  <HighlightedText text={title} query={highlight} />
                ) : (
                  title
                )}
              </h3>
              {displaySource && <SourceBadge trackId={id} sources={sources} />}
              {repostedBy && (
                <span
                  className="flex shrink-0 items-center text-rd-on-surface-variant"
                  title={tr("common.reposted_by", { name: repostedBy })}
                >
                  <RepeatFill size={14} />
                </span>
              )}
            </div>
            {!suppressArtists && (
              <p className="m-0 flex min-w-0 items-center truncate font-rd-display text-rd-body-md text-rd-on-surface-variant">
                {subtitle ? (
                  <span className={SUBTITLE_WRAP_CLASS}>{subtitle}</span>
                ) : clickableArtists ? (
                  <ArtistLink
                    name={artistLine}
                    artistId={artistId}
                    artistList={artistList}
                    onNavigate={onNavigate}
                    className="text-rd-on-surface-variant transition-colors hover:text-rd-on-surface"
                  />
                ) : (
                  <span className={ARTIST_PLAIN_CLASS}>{artistLine}</span>
                )}
              </p>
            )}
          </div>
        </div>

        <div
          className={cn(
            "flex shrink-0 items-center",
            queueRow ? "gap-gutter-sm" : "gap-gutter-md",
          )}
        >
          {releaseDate && (
            <span className="font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant">
              {releaseDate}
            </span>
          )}
          {duration && (
            <span
              className={`font-rd-mono text-rd-mono-sm tabular-nums ${
                queueAccent ? "text-rd-accent" : "text-rd-on-surface-variant"
              }`}
            >
              {duration}
            </span>
          )}
          {menuItems && menuItems.length > 0 && (
            <DropdownMenu
              align="end"
              trigger={
                <button
                  type="button"
                  aria-label={tr("common.more_options")}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-rd-on-surface-variant transition-colors duration-150 hover:bg-rd-surface-high hover:text-rd-on-surface active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent"
                >
                  <RdIcon name="more_vert" size={18} />
                </button>
              }
              items={menuItems}
              open={menuOpen}
              onOpenChange={onMenuOpenChange}
              position={menuPosition}
            />
          )}
          {trailingAction}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`group w-full flex items-center justify-between rounded-control ${padClass} outline-none transition-colors duration-150 ease-out ${
        className ?? ""
      } ${onPlay ? "cursor-pointer" : ""} ${onPlay && !className?.includes("hover:bg-") ? "hover:bg-border-alpha-14" : ""}`}
      {...interactionProps}
    >
      <div className={`flex items-center ${gapClass} min-w-0`}>
        {trackNumber !== undefined ? (
          <div
            className={`flex ${imageBoxClass} shrink-0 items-center justify-center ${titleClass} text-text-tertiary`}
            style={{
              fontWeight: 400,
            }}
          >
            {trackNumber}
          </div>
        ) : (
          <div
            className={`relative ${imageBoxClass} shrink-0 overflow-hidden bg-bg-panel flex items-center justify-center ${
              shape === "circle" ? "rounded-full" : "rounded-control"
            }`}
          >
            {icon ? (
              icon
            ) : (
              <CoverImage
                key={coverUrl}
                src={coverUrl}
                alt={title}
                fill
                sizes={isCompact ? "40px" : "48px"}
                placeholder="empty"
                onLoadStart={() => setCoverLoaded(isCoverReady(coverUrl))}
                onLoad={() => setCoverLoaded(true)}
                className={`object-cover pointer-events-none transition-opacity duration-300 ${
                  coverLoaded ? "opacity-100" : "opacity-0"
                }`}
                draggable={false}
              />
            )}
          </div>
        )}

        <div className={TITLE_STACK_CLASS}>
          <div className={TITLE_ROW_CLASS}>
            {suppressArtists && isExplicit && (
              <ExplicitBadge size="md" className={EXPLICIT_LEAD_CLASS} />
            )}
            <h3
              className={`m-0 max-w-[min(52vw,560px)] overflow-hidden text-ellipsis whitespace-nowrap ${titleClass} leading-[1.2] text-text-primary`}
              style={{
                fontWeight: suppressArtists ? 500 : 400,
              }}
            >
              {highlight ? (
                <HighlightedText text={title} query={highlight} />
              ) : (
                title
              )}
            </h3>
            {displaySource && <SourceBadge trackId={id} sources={sources} />}
            {repostedBy && (
              <div
                className={REPOST_ROW_CLASS}
                title={tr("common.reposted_by", { name: repostedBy })}
              >
                <RepeatFill size={14} />
                <span>{repostedBy}</span>
              </div>
            )}
          </div>
          {!suppressArtists && (
            <p
              className={`m-0 flex min-w-0 items-center ${artistClass} leading-[1.2] text-text-secondary overflow-hidden`}
              style={{
                fontWeight: 350,
              }}
            >
              {isExplicit && (
                <ExplicitBadge size="md" className={EXPLICIT_TRAIL_CLASS} />
              )}
              {subtitle ? (
                <span className={SUBTITLE_WRAP_CLASS}>{subtitle}</span>
              ) : clickableArtists ? (
                <ArtistLink
                  name={artistLine}
                  artistId={artistId}
                  artistList={artistList}
                  onNavigate={onNavigate}
                  className={ARTIST_LINK_CLASS}
                />
              ) : (
                <span className={ARTIST_PLAIN_CLASS}>{artistLine}</span>
              )}
            </p>
          )}
        </div>
      </div>

      <div className={CARD_META_GROUP_CLASS}>
        {releaseDate && <MetaText>{releaseDate}</MetaText>}
        {duration && <MetaText>{duration}</MetaText>}
        {menuItems && menuItems.length > 0 && (
          <DropdownMenu
            trigger={
              <button
                type="button"
                aria-label={tr("common.more_options")}
                className={MENU_BUTTON_CLASS}
              >
                <More2Fill size={20} />
              </button>
            }
            items={menuItems}
            open={menuOpen}
            onOpenChange={onMenuOpenChange}
            position={menuPosition}
          />
        )}
        {trailingAction}
      </div>
    </div>
  );
}

export default memo(SongCard);
