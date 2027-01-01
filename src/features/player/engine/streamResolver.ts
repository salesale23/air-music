import {
  isYoutubeSignedIn as youtubeSignedIn,
  prefersAccountPlayback as accountPlaybackWanted,
  resolveDirectAudioStream as directAudioStreamFor,
  openTvAudioStream as openTvAudioFor,
  resolveTvAudioStream as tvAudioStreamFor,
  toVideoId as videoIdFor,
} from "@/shared/youtube";
import {
  resolveSoundCloudStream as soundCloudStreamFor,
  searchSoundCloudTracks as searchSoundCloud,
  toSoundCloudTrackId as soundCloudIdFor,
} from "@/shared/media/soundcloud";
import {
  isLocalTrackId as localTrack,
  localTrackAudioUrl as localTrackUrl,
} from "@/shared/media/local";
import {
  savedAudioUrl as savedAudioUrlFor,
  savedTrackRecord as savedRecordFor,
} from "@/shared/media/saved";
import {
  isLocalStarterTrackId as localStarterId,
  localStarterTrackById as localStarterFor,
} from "@/shared/data/local-tracks";
import { isAbortError as abortMatches } from "@/shared/utils/abort";
import { log as writeLog } from "@/shared/utils/logger";
import { rememberStreamOrigin as rememberOrigin } from "./nowPlayingLog";
import {
  fromInnertubeStream as innertubePlayback,
  fromSoundCloudStream as soundCloudPlayback,
  fromTvProgressiveStream as tvProgressivePlayback,
  fromTvStream as tvPlayback,
  type PlayableTrack,
  type PlaybackStream,
} from "./playbackStream";
import { findYoutubeStandIn as locateYoutubeStandIn } from "./youtubeStandIn";
import {
  fetchSpotifyTrackById as spotifyTrackFor,
  searchSpotifyTracks as searchSpotify,
  spotifyTrackIdOf as spotifyIdFor,
} from "@/shared/media/spotify/spotifySearch";
import { findExactSongVersion as exactSongFor } from "./exactSongVersion";
import { appAllowsAccountPlayback as accountPlaybackAllowed } from "./accountPlayback";

/**
 * Online playback uses an ordered chain of sources. The track's own source is
 * tried first: SoundCloud ids begin at SoundCloud, Spotify ids begin at the
 * Spotify metadata rung, and every other id begins at YouTube Music.
 *
 * The full set of rungs is YouTube Music (signed-in TV when allowed, then
 * direct Innertube), a Spotify identity mapped to a full-length YouTube
 * stand-in, and SoundCloud. A Spotify rung only reads guest-session metadata;
 * it never plays a preview or an ad. Local and saved tracks bypass the chain.
 * When every rung fails, the combined error reports Track Unavailable together
 * with each source's own failure.
 */
export interface ResolveStreamOptions {
  progressive?: boolean;
}

export type {
  BufferedPlaybackStream,
  PlayableTrack,
  PlaybackStream,
  UrlPlaybackStream,
} from "./playbackStream";

export const TRACK_UNAVAILABLE_MESSAGE = "Track Unavailable";

type Rung = (
  track: PlayableTrack,
  signal?: AbortSignal,
) => Promise<PlaybackStream>;

const playLog = (message: string) => writeLog("cyan", "playback", message);
const failLog = (message: string) => writeLog("yellow", "playback", message);

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function artistTitleQuery(track: PlayableTrack): string {
  return [track.artists, track.title]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

async function resolveTvAudio(
  videoId: string,
  progressive: boolean,
  signal?: AbortSignal,
): Promise<PlaybackStream> {
  if (progressive) {
    const handle = await openTvAudioFor(videoId, { signal });
    return tvProgressivePlayback(handle);
  }
  const handle = await tvAudioStreamFor(videoId, { signal });
  return tvPlayback(handle);
}

/**
 * Resolve audio for one concrete YouTube video id. Signed-in TV playback is
 * attempted only when the account prefers it and the app permits it; otherwise
 * the direct Innertube path runs. A failed account attempt is folded into the
 * direct path's error so callers can report both causes.
 */
async function youtubeAudioFor(
  videoId: string,
  progressive: boolean,
  signal?: AbortSignal,
): Promise<PlaybackStream> {
  let accountFailure: string | null = null;
  const useAccountTv =
    youtubeSignedIn() &&
    accountPlaybackWanted() &&
    (await accountPlaybackAllowed());

  if (useAccountTv) {
    try {
      const viaTv = await resolveTvAudio(videoId, progressive, signal);
      viaTv.resolvedVideoId = videoId;
      playLog(`resolved youtube tv audio for ${videoId}`);
      return viaTv;
    } catch (error) {
      if (abortMatches(error, signal)) throw error;
      accountFailure = errorText(error);
      failLog(`youtube tv playback failed: ${String(error)}`);
    }
  }

  try {
    const direct = await directAudioStreamFor(videoId, { signal });
    const stream = innertubePlayback(direct);
    stream.resolvedVideoId = videoId;
    return stream;
  } catch (error) {
    if (accountFailure && error instanceof Error) {
      error.message = `${error.message} Signed-in TV: ${accountFailure}`;
    }
    throw error;
  }
}

/** YouTube Music rung: a concrete row id wins, otherwise use the catalog stand-in search. */
const youTubeRung =
  (progressive: boolean): Rung =>
  async (track, signal) => {
    const rowVideoId = videoIdFor(track.id);
    if (rowVideoId) {
      let playableId = rowVideoId;
      if (track.audioVariant) {
        const songId = await exactSongFor(track, rowVideoId, signal);
        if (songId) {
          playableId = songId;
          playLog(
            `album row ${rowVideoId} is a ${track.audioVariant}, playing the song ${songId}`,
          );
        }
      }
      return youtubeAudioFor(playableId, progressive, signal);
    }

    const standInId = await locateYoutubeStandIn(track, signal);
    if (!standInId) throw new Error("No matching YouTube track found");
    playLog(`resolved youtube stand-in ${standInId} for "${track.title}"`);
    const stream = await youtubeAudioFor(standInId, progressive, signal);
    stream.standIn = true;
    return stream;
  };

interface CanonicalTrack {
  title: string;
  artists: string;
  durationMs: number;
}

function toCanonicalTrack(hit: {
  title: string;
  artists: string;
  durationMs: number;
}): CanonicalTrack {
  return { title: hit.title, artists: hit.artists, durationMs: hit.durationMs };
}

async function lookupSpotifyMetadata(
  track: PlayableTrack,
  spotifyId: string | null,
  signal?: AbortSignal,
): Promise<CanonicalTrack> {
  if (spotifyId) {
    const byId = await spotifyTrackFor(spotifyId, signal);
    if (byId) return toCanonicalTrack(byId);
  }

  const query = artistTitleQuery(track);
  if (!query) throw new Error("no spotify match");
  const hits = await searchSpotify(query, signal, 5);
  const wantedTitle = track.title.toLowerCase();
  const hit =
    hits.find((candidate) => candidate.title.toLowerCase() === wantedTitle) ??
    hits[0];
  if (!hit) throw new Error("no spotify match");
  return toCanonicalTrack(hit);
}

/**
 * Spotify rung. Metadata from the guest session identifies the canonical
 * recording and its duration; that recording is then located as a full-length
 * YouTube stand-in. A missing full-length match fails this rung so the next
 * source can run.
 */
const spotifyRung =
  (progressive: boolean): Rung =>
  async (track, signal) => {
    const spotifyId = track.spotifyId ?? spotifyIdFor(track.id);
    const canonical = await lookupSpotifyMetadata(track, spotifyId, signal);
    const videoId = await locateYoutubeStandIn(
      {
        id: track.id,
        title: canonical.title,
        artists: canonical.artists,
        durationMs:
          canonical.durationMs > 0
            ? canonical.durationMs
            : (track.durationMs ?? 0),
      },
      signal,
    );
    if (!videoId)
      throw new Error("no full-length youtube match for spotify track");
    playLog(
      `resolved spotify track "${track.title}" via full-length youtube ${videoId}`,
    );
    const stream = await youtubeAudioFor(videoId, progressive, signal);
    stream.standIn = true;
    return stream;
  };

/** SoundCloud rung: try the track's own id, then search for the same recording. */
const soundCloudRung: Rung = async (track, signal) => {
  const ownId = soundCloudIdFor(track.id);
  if (ownId) {
    const direct = await soundCloudStreamFor(track.id, { signal });
    return soundCloudPlayback(direct);
  }

  const query = artistTitleQuery(track);
  if (!query) throw new Error("No SoundCloud match");
  const hits = await searchSoundCloud(query, signal);
  const wantedTitle = track.title.toLowerCase();
  const hit =
    hits.find(
      (candidate) => candidate.track.title.toLowerCase() === wantedTitle,
    ) ?? hits[0];
  if (!hit) throw new Error("No SoundCloud match");
  const resolved = await soundCloudStreamFor(hit.track.id, { signal });
  return soundCloudPlayback(resolved);
};

interface FallbackRung {
  name: string;
  run: Rung;
}

const noSpotifyId: Rung = () => Promise.reject(new Error("no spotify id"));

/**
 * Order the rungs for a track. Its own source comes first and the rest remain
 * fallbacks in a fixed order. Spotify has no audio here, so its rung performs
 * the metadata probe followed by the full-length YouTube stand-in lookup.
 */
function fallbackChain(
  progressive: boolean,
  hasSpotifyId: boolean,
  fromSoundCloud: boolean,
  fromSpotify: boolean,
): FallbackRung[] {
  const youtube: FallbackRung = {
    name: "youtube",
    run: youTubeRung(progressive),
  };
  const spotify: FallbackRung = {
    name: "spotify",
    run: hasSpotifyId ? spotifyRung(progressive) : noSpotifyId,
  };
  const soundcloud: FallbackRung = { name: "soundcloud", run: soundCloudRung };

  if (fromSoundCloud) return [soundcloud, youtube, spotify];
  if (fromSpotify) return [spotify, youtube, soundcloud];
  return [youtube, spotify, soundcloud];
}

/** Current chain activity; a timeout appends the detail so logs identify the stalled rung. */
export interface ResolveProgress {
  detail: string | null;
}

/** Run the online fallback chain, moving on after any non-abort failure. */
export async function resolveTrack(
  track: PlayableTrack,
  signal?: AbortSignal,
  options: ResolveStreamOptions = {},
  progress?: ResolveProgress,
): Promise<PlaybackStream> {
  const progressive = options.progressive ?? false;
  const spotifyIdInRow = spotifyIdFor(track.id);
  const chain = fallbackChain(
    progressive,
    Boolean(track.spotifyId || spotifyIdInRow),
    soundCloudIdFor(track.id) !== null,
    spotifyIdInRow !== null,
  );

  const failures: string[] = [];
  for (const rung of chain) {
    if (signal?.aborted) {
      throw signal.reason instanceof Error
        ? signal.reason
        : new Error("aborted");
    }
    if (progress) {
      progress.detail = [...failures, `waiting on the ${rung.name} rung`].join(
        "; ",
      );
    }
    try {
      return await rung.run(track, signal);
    } catch (error) {
      if (abortMatches(error, signal)) throw error;
      failures.push(`${rung.name} rung failed: ${errorText(error)}`);
      failLog(
        `${rung.name} rung failed for "${track.title}": ${String(error)}`,
      );
    }
  }

  if (failures.length === 0) throw new Error(TRACK_UNAVAILABLE_MESSAGE);
  throw new Error(`${TRACK_UNAVAILABLE_MESSAGE} (${failures.join("; ")})`);
}

export async function resolvePlaybackStream(
  track: PlayableTrack,
  signal?: AbortSignal,
  options: ResolveStreamOptions = {},
): Promise<PlaybackStream> {
  const stream = await resolveStream(track, signal, options);
  rememberOrigin(track.id, stream);
  return stream;
}

type StreamFactory = (track: PlayableTrack) => PlaybackStream | null;

const fromLocalStarter: StreamFactory = (track) => {
  if (!localStarterId(track.id)) return null;
  const starter = localStarterFor(track.id);
  if (!starter) return null;
  return {
    url: starter.streamUrl,
    source: "local",
    expiresAtMs: null,
    mimeType: "audio/mpeg",
    codec: "mp3",
    bitrate: 0,
  };
};

const fromLocalFile: StreamFactory = (track) =>
  localTrack(track.id)
    ? {
        url: localTrackUrl(track.id),
        source: "local",
        expiresAtMs: null,
        mimeType: "",
        codec: "local",
        bitrate: 0,
      }
    : null;

const fromSavedTrack: StreamFactory = (track) => {
  const record = savedRecordFor(track.id);
  if (!record) return null;
  return {
    url: savedAudioUrlFor(record),
    expiresAtMs: null,
    mimeType: record.mimeType,
    codec: "local",
    bitrate: 0,
  };
};

function directStreamFor(track: PlayableTrack): PlaybackStream | null {
  return (
    fromLocalStarter(track) ?? fromLocalFile(track) ?? fromSavedTrack(track)
  );
}

async function resolveStream(
  track: PlayableTrack,
  signal?: AbortSignal,
  options: ResolveStreamOptions = {},
): Promise<PlaybackStream> {
  const direct = directStreamFor(track);
  if (direct) return direct;

  if (options.progressive) {
    return withResolveTimeout(signal, (bounded, progress) =>
      resolveTrack(track, bounded, options, progress),
    );
  }
  return resolveTrack(track, signal, options);
}

export const RESOLVE_TIMEOUT_MS = 25_000;
export const RESOLVE_TIMEOUT_MESSAGE =
  "Timed out looking for a playable stream";

function timeoutError(detail: string | null): Error {
  return new Error(
    detail ? `${RESOLVE_TIMEOUT_MESSAGE}: ${detail}` : RESOLVE_TIMEOUT_MESSAGE,
  );
}

export async function withResolveTimeout<T>(
  signal: AbortSignal | undefined,
  run: (signal: AbortSignal, progress: ResolveProgress) => Promise<T>,
  timeoutMs = RESOLVE_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  const progress: ResolveProgress = { detail: null };
  let timer: ReturnType<typeof setTimeout> | undefined;

  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const timedOut = timeoutError(progress.detail);
      controller.abort(timedOut);
      reject(timedOut);
    }, timeoutMs);
  });

  const abortFromParent = () => controller.abort(signal?.reason);
  if (signal?.aborted) {
    abortFromParent();
  } else {
    signal?.addEventListener("abort", abortFromParent, { once: true });
  }

  try {
    const work = run(controller.signal, progress);
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abortFromParent);
  }
}
