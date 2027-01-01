import { memo, useCallback } from "react";
import { SongCardWithMenu, playerEngine } from "@/features/player";
import type { Track } from "@/shared/types";
import { formatTrackDuration } from "../local/lib/formatLocalDurations";
import { TrackRowFrame } from "./VirtualTrackList";

export interface SongTrackRowProps {
  track: Track;
  queue: Track[];
  context: string;
  highlight?: string;
  top: number;
  /** show artist links when the track carries artist ids */
  linkArtists?: boolean;
  onRemoveFromDevice?: () => void;
}

/**
 * One virtualised row of the library song lists (cached, saved likes, local
 * files): a song card with its context menu that starts playback in `queue`
 * under `context`.
 */
export const SongTrackRow = memo(function SongTrackRow({
  track,
  queue,
  context,
  highlight,
  top,
  linkArtists = false,
  onRemoveFromDevice,
}: SongTrackRowProps) {
  const play = useCallback(
    () => void playerEngine.playTrack(track, queue, context),
    [track, queue, context],
  );

  return (
    <TrackRowFrame top={top}>
      <SongCardWithMenu
        id={track.id}
        title={track.title}
        artists={track.artists}
        {...(linkArtists
          ? { artistId: track.artistId, artistList: track.artistList }
          : {})}
        coverUrl={track.coverUrl}
        duration={formatTrackDuration(track.durationMs)}
        durationMs={track.durationMs}
        highlight={highlight}
        onPlay={play}
        onRemoveFromDevice={onRemoveFromDevice}
      />
    </TrackRowFrame>
  );
});

export default SongTrackRow;
