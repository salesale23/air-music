import { playerEngine } from "@/features/player/engine/playerEngine";
import {
  usePlayerStore,
  type PlayerState,
} from "@/features/player/store/playerStore";
import type { Track } from "@/shared/types";
import {
  sharedAirItemIdOf,
  type SharedAirPlayerSnapshot,
  type SharedAirQueueTrack,
} from "./sharedAirTracks";

/** adds a song a guest asked for to the host's queue; starts playback when nothing is loaded */
export function addGuestTrack(track: Track, itemId: string): void {
  const tagged: SharedAirQueueTrack = { ...track, sharedAirItemId: itemId };
  const { currentTrack, queue } = usePlayerStore.getState();
  if (!currentTrack && queue.length === 0) {
    playerEngine.playNext(tagged);
    return;
  }
  playerEngine.addToQueue(tagged);
}

/** takes a guest-added song out of the host's queue; the playing song is never cut */
export function removeGuestTrack(itemId: string): void {
  const { queue, currentIndex } = usePlayerStore.getState();
  const slot = queue.findIndex((item) => sharedAirItemIdOf(item) === itemId);
  if (slot < 0 || slot === currentIndex) return;
  playerEngine.removeFromQueue(slot);
}

export function readHostPlayer(): SharedAirPlayerSnapshot {
  const { status, positionMs, queue, currentIndex, currentTrack } =
    usePlayerStore.getState();
  return { status, positionMs, queue, currentIndex, currentTrack };
}

/** one signature token per queue row: song id, then the guest item id when it has one */
function signatureRows(queue: Track[]): string {
  const rows: string[] = [];
  for (const item of queue) {
    const guestItem = sharedAirItemIdOf(item) ?? "";
    rows.push(`${item.id}#${guestItem}`);
  }
  return rows.join(",");
}

/** what makes a new snapshot worth sending: the queue, the current song or playing/paused */
function queueSignature(state: PlayerState): string {
  return [
    state.status,
    state.currentIndex,
    state.currentTrack?.id ?? "",
    signatureRows(state.queue),
  ].join("|");
}

/** how far the position has to jump, beyond normal playback, to count as a seek */
const HOST_SEEK_JUMP_MS = 1500;

/** calls onChange whenever the host's queue or playback changes, including seeks; returns the unsubscribe */
export function watchHostQueue(onChange: () => void): () => void {
  const initial = usePlayerStore.getState();
  let signature = queueSignature(initial);
  // where playback was when the signature last changed, and when that was
  let anchorPos = initial.positionMs;
  let anchorAt = Date.now();

  /** moves the playback anchor to this state and tells the listener */
  function report(state: PlayerState, now: number): void {
    anchorPos = state.positionMs;
    anchorAt = now;
    onChange();
  }

  return usePlayerStore.subscribe((state) => {
    const next = queueSignature(state);
    if (next !== signature) {
      signature = next;
      report(state, Date.now());
      return;
    }
    // a seek moves the position away from where steady playback would have taken it
    const now = Date.now();
    const elapsed = state.status === "playing" ? now - anchorAt : 0;
    const expected = anchorPos + elapsed * (state.playbackRate || 1);
    if (Math.abs(state.positionMs - expected) > HOST_SEEK_JUMP_MS) {
      report(state, now);
    }
  });
}
