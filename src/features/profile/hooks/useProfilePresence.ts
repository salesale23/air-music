import { formatArtists } from "@/shared/api/track";
import { usePlayerState } from "@/features/player/hooks/usePlayerState";
import { mediaUrl } from "@/shared/api";
import { isLocalTrackId } from "@/shared/media/local";
import {
  realtimeClient,
  useNowPlaying,
  useRealtimeState,
  type NowPlayingTrack,
} from "@/shared/realtime";
import type { Track } from "@/shared/types";
import type { ProfileCard } from "../model/types";

/** the track on the activity card; positionMs was the position at local time at */
export interface PresenceTrack {
  title: string;
  artists: string;
  coverUrl?: string;
  durationMs: number | null;
  positionMs: number;
  at: number;
  /** someone else's track as the local player takes it (listen along); none on the owner's own card */
  playable?: Track;
}

/** a watched listener's track as the local player plays it */
function playableOf(
  track: NowPlayingTrack,
  coverUrl: string | undefined,
): Track {
  const artistList: { id?: string; name: string }[] = track.artists.map(
    (artist) =>
      artist.id ? { id: artist.id, name: artist.name } : { name: artist.name },
  );
  const identified = artistList.find((artist) => artist.id);
  const playable: Track = {
    id: track.id,
    title: track.title,
    artists: formatArtists(artistList as never),
    artistList,
    artistId: identified?.id,
    coverUrl: coverUrl ?? "",
    durationMs: track.durationMs ?? 0,
    playCount: 0,
  };
  if (track.explicit !== undefined) playable.explicit = track.explicit;
  return playable;
}

export interface ProfilePresence {
  /** false while the server has not said yet (or the socket is down): neither online nor offline */
  known: boolean;
  online: boolean;
  track: PresenceTrack | null;
  playing: boolean;
}

const OFFLINE: ProfilePresence = {
  known: true,
  online: false,
  track: null,
  playing: false,
};
const UNKNOWN: ProfilePresence = { ...OFFLINE, known: false };

/**
 * Whether the person of a profile is online and what they play. A visitor reads it from the socket
 * (the server's word, and only when the owner shares it); the owner reads their own player and
 * their own socket, so it shows at once and without asking the server.
 */
export function useProfilePresence(profile: ProfileCard): ProfilePresence {
  const own = profile.live === "own";
  const watched = useNowPlaying(own ? null : profile.userId);
  const socket = useRealtimeState();
  const player = usePlayerState();

  if (own) return ownPresence(socket === "open", player);
  if (!watched) return profile.userId ? UNKNOWN : OFFLINE;

  if (watched.status === "loading" || watched.status === "failed") {
    return UNKNOWN;
  }
  if (watched.status !== "ready" || !watched.online) return OFFLINE;

  const song = watched.nowPlaying;
  const coverUrl = song?.track.coverUrl
    ? mediaUrl(song.track.coverUrl)
    : undefined;
  const track: PresenceTrack | null = song
    ? {
        title: song.track.title,
        artists: formatArtists(song.track.artists as never),
        coverUrl,
        durationMs: song.track.durationMs,
        positionMs: song.positionMs,
        // the position was theirs when the server stamped it, not when this desktop heard of it:
        // a profile opened mid-track continues from where they are
        at: Math.min(Date.now(), realtimeClient.localTime(song.serverTime)),
        playable: playableOf(song.track, coverUrl),
      }
    : null;

  return {
    known: true,
    online: true,
    track,
    playing: Boolean(song?.playing),
  };
}

function ownPresence(
  socketOpen: boolean,
  player: ReturnType<typeof usePlayerState>,
): ProfilePresence {
  const current = player.currentTrack;
  const localVisible =
    current && player.status !== "idle" && !isLocalTrackId(current.id)
      ? current
      : null;

  const track: PresenceTrack | null = localVisible
    ? {
        title: localVisible.title,
        artists: localVisible.artists,
        coverUrl: localVisible.coverUrl || undefined,
        durationMs: player.durationMs > 0 ? player.durationMs : null,
        positionMs: player.positionMs,
        at: Date.now(),
      }
    : null;
  const activeStatus =
    player.status === "playing" || player.status === "loading";

  return {
    known: true,
    online: socketOpen,
    track,
    playing: localVisible !== null && activeStatus,
  };
}
