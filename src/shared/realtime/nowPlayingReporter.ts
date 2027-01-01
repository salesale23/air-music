import { isLocalTrackId } from "@/shared/media/local";
import { RealtimeError } from "./realtimeClient";

/** What the player looks like right now, as far as the listeners' profile cares. */
export interface PlayerSample {
  trackId: string | null;
  status: string;
  positionMs: number;
}

export interface NowPlayingSink {
  update(input: {
    trackId: string;
    positionMs: number;
    playing: boolean;
  }): Promise<unknown>;
  clear(): Promise<unknown>;
}

// track changes in a row (skipping through a queue) become one update
const SETTLE_MS = 400;
// a position this far from where playback should be is a seek
const SEEK_THRESHOLD_MS = 3_000;
const MAX_POSITION_MS = 6 * 60 * 60 * 1000;

interface SentRecord {
  trackId: string;
  playing: boolean;
  positionMs: number;
  at: number;
}

// the server would not take this track (it does not know it); anything else (offline, no answer,
// a full rate bucket) says nothing about the track, and a reconnect (resend) says it again
function isRefusal(error: unknown): boolean {
  return (
    error instanceof RealtimeError &&
    (error.code === "not_found" || error.code === "bad_request")
  );
}

function clampPosition(positionMs: number): number {
  return Math.min(MAX_POSITION_MS, Math.max(0, Math.round(positionMs)));
}

/**
 * Tells the server which track the listener is on: only its id, on a track change, a pause or
 * resume and a seek, never on a timer. The server looks up what the track is and shows it to
 * whoever has the profile open. Local files and an idle player count as "not playing", and so does
 * a track the server refused (it does not know it): the profile then says nothing plays instead of
 * still showing the track before it.
 */
export class NowPlayingReporter {
  private latest: PlayerSample | null = null;
  private lastSent: SentRecord | "cleared" | null = null;
  // the track the server would not take, until the player moves to another one
  private refusedTrackId: string | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly sink: NowPlayingSink,
    private readonly now: () => number = Date.now,
  ) {}

  /** The player changed (called on every store update, cheap when nothing that matters moved). */
  sample(next: PlayerSample): void {
    this.latest = next;
    if (this.differs(next)) this.scheduleSend();
  }

  /** The socket signed in again: whatever the server held is gone, say it once more. */
  resend(): void {
    this.lastSent = null;
    if (this.latest) this.scheduleSend();
  }

  dispose(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = null;
  }

  /** the id worth telling the server about, or null when nothing should be shared */
  private shareableId(sample: PlayerSample): string | null {
    if (!sample.trackId || isLocalTrackId(sample.trackId)) return null;
    if (sample.trackId === this.refusedTrackId) return null;
    return sample.status === "idle" ? null : sample.trackId;
  }

  private isPlaying(sample: PlayerSample): boolean {
    return sample.status === "playing" || sample.status === "loading";
  }

  private differs(sample: PlayerSample): boolean {
    const trackId = this.shareableId(sample);
    const sent = this.lastSent;
    if (trackId === null) return sent !== "cleared" && sent !== null;
    if (sent === null || sent === "cleared") return true;
    if (sent.trackId !== trackId || sent.playing !== this.isPlaying(sample)) {
      return true;
    }
    // where the track should be by now if nobody touched it
    const expected = sent.playing
      ? sent.positionMs + (this.now() - sent.at)
      : sent.positionMs;
    return Math.abs(sample.positionMs - expected) > SEEK_THRESHOLD_MS;
  }

  // a pending send is never pushed back: while a track plays the player changes every ~250 ms
  // (timeupdate), which would keep a seek from ever going out; the send takes the latest sample
  private scheduleSend(): void {
    if (this.settleTimer) return;
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.flush();
    }, SETTLE_MS);
  }

  private flush(): void {
    const sample = this.latest;
    if (sample?.trackId !== this.refusedTrackId) this.refusedTrackId = null;
    if (!sample || !this.differs(sample)) return;

    const trackId = this.shareableId(sample);
    if (trackId === null) {
      this.lastSent = "cleared";
      void this.sink.clear().catch(() => {
        // offline: the server drops the state with the socket anyway
      });
      return;
    }

    const playing = this.isPlaying(sample);
    const positionMs = clampPosition(sample.positionMs);
    const record: SentRecord = {
      trackId,
      playing,
      positionMs,
      at: this.now(),
    };
    this.lastSent = record;
    void this.sink
      .update({ trackId, positionMs, playing })
      .catch((error: unknown) => {
        if (!isRefusal(error) || this.lastSent !== record) return;
        // refused: the server still holds the track before this one, so clear it; this track is
        // not offered again until the player moves to another
        this.refusedTrackId = trackId;
        this.scheduleSend();
      });
  }
}
