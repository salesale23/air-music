import { createTranslatorSync, getStoredLocale } from "@/languages";
import { showToast } from "@/shared/ui";
import {
  playerEngine,
  type FollowHostUpdate,
} from "@/features/player/engine/playerEngine";
import type { SharedAirSnapshot } from "@/../electron/shared-air-protocol";
import { fromSharedAirTrack } from "./sharedAirTracks";

/** host songs that would not load on this device during the current session */
const failedTrackIds = new Set<string>();
let following = false;
/** the host song being followed, for the "couldn't play" message */
let currentLabel: string | undefined;

function say(key: string): string {
  return createTranslatorSync(getStoredLocale())(key);
}

function songLabel(snapshot: SharedAirSnapshot): string | undefined {
  const current = snapshot.current;
  if (!current) return undefined;
  const names = current.artists.map((artist) => artist.name);
  const artists = names.join(", ");
  return artists ? `${current.title} — ${artists}` : current.title;
}

function reportFollowError(info: { trackId: string }): void {
  // one message per song, however many times the player reports it
  if (failedTrackIds.has(info.trackId)) return;
  failedTrackIds.add(info.trackId);
  const description = currentLabel ? { description: currentLabel } : undefined;
  showToast(say("shared_air.follow_failed"), "error", description);
}

/** switches the follow session on with the first snapshot of a session */
function beginFollowing(): void {
  if (following) return;
  following = true;
  failedTrackIds.clear();
  playerEngine.onFollowError = reportFollowError;
}

/** the snapshot as a follow update, moved on by the time it spent in transit */
function projectUpdate(
  snapshot: SharedAirSnapshot,
  receivedAt: number,
): FollowHostUpdate {
  const current = snapshot.current;
  const transit = snapshot.playing ? Math.max(0, Date.now() - receivedAt) : 0;
  return {
    current: current ? fromSharedAirTrack(current) : null,
    upNext: snapshot.upNext.map((item) => fromSharedAirTrack(item.track)),
    positionMs: Math.max(0, snapshot.positionMs + transit),
    playing: snapshot.playing,
  };
}

/**
 * Makes this Air play what the host is playing. `receivedAt` is when the
 * snapshot reached the app: a snapshot applied a little late (queued while
 * joining) is projected forward, so the guest lands on the host's current
 * spot instead of where they were when it was sent. A song that failed to
 * load here is skipped until the host moves on to another one.
 */
export function followGuestSnapshot(
  snapshot: SharedAirSnapshot,
  receivedAt: number = Date.now(),
): void {
  beginFollowing();
  const current = snapshot.current;
  if (current && failedTrackIds.has(current.id)) return;
  currentLabel = songLabel(snapshot);
  playerEngine.followHost(projectUpdate(snapshot, receivedAt));
}

/** Stops following the host; the guest's own queue and place come back, paused. */
export function stopFollowingGuest(): void {
  following = false;
  failedTrackIds.clear();
  currentLabel = undefined;
  playerEngine.stopFollowingHost();
}
