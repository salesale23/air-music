import { memo, useCallback, useMemo } from "react";
import { useContextMenu } from "@/shared/hooks";
import SongCard from "./SongCard";
import { useSongMenuItems } from "../hooks/useSongMenuItems";
import { runTrackDoubleClick } from "../engine/doubleClickTrack";
import { usePlayerStore } from "../store/playerStore";
import { useToast } from "@/shared/ui";
import { useTranslation } from "@/languages";

import type { TrackArtist } from "@/shared/types";
import { isLocalTrackId } from "@/shared/media/local";
import { formatArtists } from "@/shared/api/track";
import { cn } from "@/shared/lib";

export interface SongCardWithMenuProps {
  id?: string;
  title: string;
  artists: string | TrackArtist[] | unknown;
  artistId?: string;
  artistList?: TrackArtist[];
  coverUrl: string;
  className?: string;
  onPlay?: () => void;
  duration?: string;
  durationMs?: number;
  releaseDate?: string;
  /** replaces the artists of the second line (artist pages) */
  subtitle?: React.ReactNode;
  explicit?: boolean;
  hideArtists?: boolean;
  imageShape?: "square" | "circle";
  trackNumber?: number;
  repostedBy?: string;
  searchType?: "track" | "album" | "artist" | "playlist";
  totalTracks?: number;
  playlistId?: string;
  playlistItemId?: string;
  playlistTitle?: string;
  onNavigate?: () => void;
  compact?: boolean;
  icon?: React.ReactNode;
  showReorderHandle?: boolean;
  onGrabStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  highlight?: string;
  trailingAction?: React.ReactNode;
  /** play queue rows: adds "Remove from queue" to the card menu */
  onRemoveFromQueue?: () => void;
  onRemoveFromDevice?: () => void;
  /**
   * listed but not playable yet (a track of an upcoming album): greyed out, as youtube music
   * shows it, with "Not out yet" in the row where the length goes, and nothing on it reacts
   * (no play, no menu)
   */
  unavailable?: boolean;
  /** why it is `unavailable`: "Premium only" for "premium", else "Not out yet" */
  unavailableReason?: "premium";
  showSource?: boolean;
  sources?: string[];
  /** row look: "rd" is the redesign album/playlist detail row, default stays original */
  variant?: "default" | "rd";
  /** rd variant only: the row of the track that is playing right now */
  active?: boolean;
  /** rd variant only: queue-row look (tighter gaps, accent tint on the playing row) */
  queueRow?: boolean;
}

/** "m:ss" / "h:mm:ss" label → milliseconds (0 when unparseable). */
function durationMsFromLabel(duration: string | undefined, durationMs: number | undefined): number {
  if (durationMs !== undefined) return durationMs;
  if (!duration) return 0;
  const parts = duration.split(":").map(Number);
  if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
  if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
  return 0;
}

function SongCardWithMenu({
  id,
  title,
  artists,
  artistId,
  artistList,
  coverUrl,
  className,
  onPlay,
  duration,
  durationMs,
  releaseDate,
  subtitle,
  explicit,
  hideArtists,
  imageShape,
  trackNumber,
  repostedBy,
  searchType,
  totalTracks,
  playlistId,
  playlistItemId,
  playlistTitle,
  onNavigate,
  compact,
  icon,
  showReorderHandle,
  onGrabStart,
  highlight,
  trailingAction,
  onRemoveFromQueue,
  onRemoveFromDevice,
  unavailable,
  unavailableReason,
  showSource,
  sources,
  variant,
  active,
  queueRow,
}: SongCardWithMenuProps) {
  const safeArtists = formatArtists(artists as never);
  const resolvedDurationMs = useMemo(
    () => durationMsFromLabel(duration, durationMs),
    [duration, durationMs],
  );

  const menuItems = useSongMenuItems({
    id,
    title,
    artists: safeArtists,
    artistId,
    artistList,
    coverUrl,
    duration,
    durationMs: resolvedDurationMs,
    searchType,
    totalTracks,
    playlistId,
    playlistItemId,
    playlistTitle,
    onRemoveFromQueue,
    onRemoveFromDevice,
  });

  const contextMenu = useContextMenu(menuItems.length > 0);

  const { t } = useTranslation();
  const { toast } = useToast();
  const trackDoubleClickBehavior = usePlayerStore(
    (state) => state.trackDoubleClickBehavior,
  );

  const handleDoubleClick = useCallback(() => {
    if (!id) return;
    runTrackDoubleClick(
      trackDoubleClickBehavior,
      {
        id,
        title,
        artists: safeArtists,
        artistId,
        artistList,
        coverUrl,
        durationMs: resolvedDurationMs,
        playCount: 0,
      },
      onPlay,
      toast,
      t,
    );
  }, [
    trackDoubleClickBehavior,
    id,
    title,
    safeArtists,
    artistId,
    artistList,
    coverUrl,
    resolvedDurationMs,
    onPlay,
    toast,
    t,
  ]);

  if (unavailable) {
    return (
      // no tooltip: the app's tooltip floated off the row, so the note sits in the row itself
      <div aria-disabled className="cursor-default select-none">
        <SongCard
          id={id}
          title={title}
          highlight={highlight}
          artists={safeArtists}
          artistId={artistId}
          artistList={artistList}
          artistsClickable={false}
          coverUrl={coverUrl}
          className={cn(className, "pointer-events-none opacity-40")}
          duration={
            unavailableReason === "premium"
              ? t("player.premium_only")
              : t("player.not_out_yet")
          }
          releaseDate={releaseDate}
          subtitle={subtitle}
          explicit={explicit}
          hideArtists={hideArtists}
          imageShape={imageShape}
          trackNumber={trackNumber}
          compact={compact}
          icon={icon}
          menuItems={[]}
          variant={variant}
          active={active}
          queueRow={queueRow}
        />
      </div>
    );
  }

  return (
    <SongCard
      id={id}
      title={title}
      highlight={highlight}
      artists={safeArtists}
      artistId={artistId}
      artistList={artistList}
      artistsClickable={!isLocalTrackId(id)}
      coverUrl={coverUrl}
      className={className}
      onPlay={onPlay}
      onDoubleClick={handleDoubleClick}
      duration={duration}
      releaseDate={releaseDate}
      subtitle={subtitle}
      explicit={explicit}
      hideArtists={hideArtists}
      imageShape={imageShape}
      trackNumber={trackNumber}
      repostedBy={repostedBy}
      menuItems={menuItems}
      menuOpen={contextMenu.open}
      onMenuOpenChange={contextMenu.onOpenChange}
      onContextMenu={contextMenu.onContextMenu}
      menuPosition={contextMenu.position}
      onNavigate={onNavigate}
      compact={compact}
      icon={icon}
      showReorderHandle={showReorderHandle}
      onGrabStart={onGrabStart}
      trailingAction={trailingAction}
      showSource={showSource}
      sources={sources}
      variant={variant}
      active={active}
      queueRow={queueRow}
    />
  );
}

export default memo(SongCardWithMenu);
