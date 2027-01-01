import { useEffect as useEff, useRef as useBox, useState as useS } from "react";
import { usePlayerState as usePlayer } from "@/features/player/hooks/usePlayerState";
import { useCoverSrc as useCover } from "@/features/covers";
import {
  primaryArtistId as resolveLeadArtistId,
  useArtistAvatar as useArtistImage,
} from "@/features/artist";
import {
  api as client,
  mediaUrl as mediaURL,
  toMaxQualityAvatarUrl as maxAvatar,
} from "@/shared/api";
import { getAuthSession as readSession } from "@/shared/api/auth-session";
import type {
  DiscordRpcLabels as RpcLabels,
  DiscordRpcStatePayload as RpcPayload,
} from "../contracts";
import {
  discordRpcSettingsOf as rpcSettingsOf,
  useDiscordSettingsStore as useRpcSettings,
} from "../store/discordSettingsStore";
import { isLocalTrackId as isLocalId } from "@/shared/media/local";
import { useAuthStore as useAuth } from "@/features/auth";
import { trackArtistNames as artistNames } from "@/shared/lib/trackArtistNames";
import {
  createTranslatorSync as makeTranslator,
  getStoredLocale as storedLocale,
} from "@/languages";

const YT_STILL = /^https?:\/\/i\.ytimg\.com\//i;
const GOOGLE_IMG_HOST = /googleusercontent\.com|ggpht\.com/i;
const GOOGLE_SIZE_PATTERN = /=w\d+-h\d+(?:-[a-zA-Z0-9_-]+)*/;
const GOOGLE_SQUARE = "=w544-h544-l90-rj";
const COVER_CACHE_CAP = 200;
const SEEK_SLACK = 2500;

/** the rpc label fields and the translation key each one is read from */
const LABEL_TABLE: [keyof RpcLabels, string][] = [
  ["listenOnAir", "discord.listen_on_air"],
  ["myProfile", "discord.my_profile"],
  ["downloadAir", "discord.download_air"],
  ["listeningToAir", "discord.listening_to_air"],
  ["notListeningNow", "discord.not_listening_now"],
  ["unknownTitle", "discord.unknown_title"],
  ["unknownArtist", "discord.unknown_artist"],
  ["pausedSuffix", "now_playing.paused"],
];

const squareCache = new Map<string, string | null>();

/** missing covers and 4:3 youtube stills are the ones worth a catalog lookup */
function needsSquareLookup(url: string | undefined): boolean {
  return !url || YT_STILL.test(url);
}

/** tiny googleusercontent thumbnails (w120-h120) are upgraded to crisp 544x544 square art */
function upgradeCover(url: string): string {
  if (!GOOGLE_IMG_HOST.test(url)) return url;
  if (!GOOGLE_SIZE_PATTERN.test(url)) return url;
  return url.replace(GOOGLE_SIZE_PATTERN, GOOGLE_SQUARE);
}

/** keeps the newest lookups and drops the oldest once the cache is full */
function cacheSquareCover(trackId: string, url: string | null): void {
  squareCache.delete(trackId);
  squareCache.set(trackId, url);
  if (squareCache.size <= COVER_CACHE_CAP) return;
  const oldest = squareCache.keys().next().value;
  if (oldest !== undefined) squareCache.delete(oldest);
}

interface SquareArt {
  trackId: string;
  url: string | null;
}

/**
 * Radio and wave tracks often arrive without a cover url, or with a 4:3 letterboxed i.ytimg.com
 * still (which the app auto-crops in CSS, but Discord RPC draws raw). Asks the catalog once per
 * track for the square YouTube Music / SoundCloud artwork instead.
 */
function useSquareArtwork(
  trackId: string | undefined,
  baseCover: string | undefined,
): SquareArt | null {
  const [resolved, setResolved] = useS<SquareArt | null>(null);

  useEff(() => {
    if (!trackId || isLocalId(trackId) || !needsSquareLookup(baseCover)) {
      return;
    }

    if (squareCache.has(trackId)) {
      const cached = squareCache.get(trackId) ?? null;
      setResolved((previous) =>
        previous && previous.trackId === trackId && previous.url === cached
          ? previous
          : { trackId, url: cached },
      );
      return;
    }

    let cancelled = false;
    client
      .getTrack(trackId)
      .then((details) => {
        if (cancelled) return;
        const raw = details.cover?.url ? mediaURL(details.cover.url) : "";
        const square = raw && !YT_STILL.test(raw) ? upgradeCover(raw) : null;
        cacheSquareCover(trackId, square);
        setResolved({ trackId, url: square });
      })
      .catch(() => {
        if (cancelled) return;
        cacheSquareCover(trackId, null);
      });

    return () => {
      cancelled = true;
    };
  }, [trackId, baseCover]);

  return resolved;
}

function buildLabels(tr: (key: string) => string): RpcLabels {
  const labels: Partial<Record<keyof RpcLabels, string>> = {};
  for (const [field, key] of LABEL_TABLE) {
    labels[field] = tr(key);
  }
  return labels as RpcLabels;
}

interface PushedSnapshot {
  trackId: string | null;
  status: string;
  positionMs: number;
  timestamp: number;
  artistAvatar: string | undefined;
  coverUrl: string | undefined;
  profileUsername: string | undefined;
}

function blankSnapshot(): PushedSnapshot {
  return {
    trackId: null,
    status: "idle",
    positionMs: 0,
    timestamp: Date.now(),
    artistAvatar: undefined,
    coverUrl: undefined,
    profileUsername: undefined,
  };
}

export function useDiscordSync() {
  const playback = usePlayer();
  const track = playback.currentTrack;
  const username = useAuth((state) => state.user?.username) ?? undefined;
  const resolvedCover = useCover(track?.coverUrl);
  const rawCover = resolvedCover || track?.coverUrl;
  const squareArt = useSquareArtwork(track?.id, rawCover);

  let coverForRpc: string | undefined;
  if (track?.id && squareArt?.trackId === track.id && squareArt.url) {
    coverForRpc = squareArt.url;
  } else if (rawCover) {
    coverForRpc = upgradeCover(rawCover);
  }

  const leadArtistId = resolveLeadArtistId(track?.artistId, track?.artistList);
  const rawAvatar = useArtistImage(leadArtistId);
  const avatar = maxAvatar(rawAvatar ?? undefined) || undefined;

  // hand the current settings to the main process once, when the app starts
  useEff(() => {
    window.airElectron?.discordUpdateSettings?.(
      rpcSettingsOf(useRpcSettings.getState()),
    );
  }, []);

  // signing out clears the presence
  useEff(() => {
    const onAuthChanged = () => {
      if (readSession()) return;
      window.airElectron?.discordUpdateState?.({
        status: "idle",
        track: null,
        positionMs: 0,
        durationMs: 0,
      });
    };
    window.addEventListener("auth:changed", onAuthChanged);
    return () => {
      window.removeEventListener("auth:changed", onAuthChanged);
    };
  }, []);

  // what was last sent, kept to predict where playback should be by the next update
  const lastPush = useBox<PushedSnapshot>(blankSnapshot());

  useEff(() => {
    if (!window.airElectron?.discordUpdateState) return;

    const trackId = track?.id ?? null;
    const now = Date.now();
    const before = lastPush.current;

    const trackChanged = before.trackId !== trackId;
    const statusChanged = before.status !== playback.status;
    const detailsChanged =
      before.artistAvatar !== avatar ||
      before.coverUrl !== coverForRpc ||
      before.profileUsername !== username;

    // a jump of more than 2.5s away from where playback should be by now counts as a seek
    let seeked = false;
    if (!trackChanged && !statusChanged && before.status === "playing") {
      const predicted = before.positionMs + (now - before.timestamp);
      seeked = Math.abs(playback.positionMs - predicted) > SEEK_SLACK;
    }

    // Discord rate-limits presence updates, so only a meaningful change goes over IPC
    if (!trackChanged && !statusChanged && !detailsChanged && !seeked) {
      return;
    }

    lastPush.current = {
      trackId,
      status: playback.status,
      positionMs: playback.positionMs,
      timestamp: now,
      artistAvatar: avatar,
      coverUrl: coverForRpc,
      profileUsername: username,
    };

    const tr = makeTranslator(storedLocale());
    const payload: RpcPayload = {
      status: playback.status,
      labels: buildLabels(tr),
      track: track
        ? {
            id: isLocalId(track.id) ? "" : track.id,
            title: track.title,
            artist: artistNames(track),
            artistId: leadArtistId,
            album:
              typeof track.album === "string"
                ? track.album
                : track.album?.title,
            coverUrl: coverForRpc,
            durationMs: track.durationMs || playback.durationMs,
          }
        : null,
      positionMs: playback.positionMs,
      durationMs: playback.durationMs || track?.durationMs || 0,
      artistImageUrl: avatar,
      profileUsername: username,
    };

    window.airElectron.discordUpdateState(payload);
  }, [
    playback.status,
    playback.positionMs,
    playback.durationMs,
    track,
    coverForRpc,
    avatar,
    leadArtistId,
    username,
  ]);
}
