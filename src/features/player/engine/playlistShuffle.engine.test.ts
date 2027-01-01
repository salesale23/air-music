import { beforeEach, describe, expect, it } from "vitest";
import {
  playerEngine as engine,
  usePlayerStore as store,
} from "./playerEngine";
import type { Track as Song } from "@/shared/types";

const coverOf = (id: string) => `https://example.com/cover-${id}.jpg`;

const AUTOPLAY_OFF = { autoplaySimilar: false };

const makeTrack = (id: string): Song => ({
  playCount: 0,
  coverUrl: coverOf(id),
  durationMs: 180000,
  artists: `Artist ${id}`,
  title: `Track ${id}`,
  id,
});

const makePlaylist = (count: number) =>
  Array.from({ length: count }, (_, i) => makeTrack(String(i + 1)));

const ids = (tracks: Song[]) => tracks.map((track) => track.id);

const snap = () => store.getState();

async function startAt(list: Song[], at: number, context: string) {
  await engine.playTrack(list[at], list, context, null);
}

async function resetPlayer() {
  await engine.stopAndClear();
  store.setState({
    error: null,
    playbackContext: null,
    ...AUTOPLAY_OFF,
    shuffle: false,
    repeat: "off",
    durationMs: 0,
    positionMs: 0,
    currentTrack: null,
    currentIndex: -1,
    queue: [],
    status: "idle",
  });
}

const SUITE = "shuffle toggled during a playlist (LIN-352)";
const T_PLAYING_ON_TOP =
  "puts the playing song on top and shuffles the whole playlist after it, played songs included";
const T_NO_RESTART = "does not restart the playing song";
const T_EVERY_ONCE =
  "plays every playlist song exactly once across a full shuffled run";
const T_RESTORE_ORDER =
  "restores the playlist order from the current song when shuffle goes off";
const T_PLAY_NEXT_PICK =
  "keeps a play-next pick right after the current song when shuffle goes off";
const T_START_SHUFFLED =
  "starting a playlist with shuffle on puts the clicked song first and shuffles the rest";
const T_NON_PLAYLIST =
  "keeps today's behavior for a queue that is not a playlist";
const T_FORGET_RADIO = "forgets the playlist once a radio starts";
const T_LATE_TRACKS =
  "adds songs that finish loading after playback started to the shuffle";
const T_BIG_PLAYLIST =
  "shuffles a 5,000 song playlist without putting it all in the queue";

describe(SUITE, () => {
  beforeEach(resetPlayer);

  it(T_PLAYING_ON_TOP, async () => {
    const list = makePlaylist(10);
    await startAt(list, 5, "playlist:p1");
    const playing = snap().currentTrack;

    engine.setShuffle(true);
    const view = snap();

    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack).toBe(playing);
    expect(view.queue[0].id).toBe("6");
    expect(new Set(ids(view.queue)).size).toBe(10);
    expect([...ids(view.queue)].sort()).toEqual([...ids(list)].sort());
    const playedIds = ["1", "2", "3", "4", "5"];
    for (const played of playedIds) {
      expect(ids(view.queue)).toContain(played);
    }
  });

  it(T_NO_RESTART, async () => {
    const list = makePlaylist(10);
    await startAt(list, 3, "playlist:p1");
    store.setState({ positionMs: 42000, status: "playing" });

    engine.setShuffle(true);
    const view = snap();

    expect(view.status).toBe("playing");
    expect(view.positionMs).toBe(42000);
    expect(view.currentTrack?.id).toBe("4");
  });

  it(T_EVERY_ONCE, async () => {
    const list = makePlaylist(120);
    await startAt(list, 60, "playlist:p1");
    engine.setShuffle(true);

    const heard = [snap().currentTrack!.id];
    for (let n = 0; n < 119; n++) {
      await engine.skipNext();
      heard.push(snap().currentTrack!.id);
    }

    const uniqueHeard = new Set(heard);
    expect(uniqueHeard.size).toBe(120);
    await engine.skipNext();
    // a manual forward press always advances, wrapping back to the start
    expect(snap().currentTrack).not.toBeNull();
  });

  it(T_RESTORE_ORDER, async () => {
    const list = makePlaylist(10);
    await startAt(list, 2, "playlist:p1");
    engine.setShuffle(true);
    await engine.skipNext();
    await engine.skipNext();
    const playing = snap().currentTrack!;
    store.setState({ positionMs: 9000, status: "playing" });

    engine.setShuffle(false);
    const view = snap();

    expect(ids(view.queue)).toEqual(ids(list));
    expect(view.currentTrack).toBe(playing);
    expect(view.queue[view.currentIndex].id).toBe(playing.id);
    expect(view.positionMs).toBe(9000);
    expect(view.status).toBe("playing");
  });

  it(T_PLAY_NEXT_PICK, async () => {
    const list = makePlaylist(6);
    await startAt(list, 0, "playlist:p1");
    engine.setShuffle(true);
    const extra = makeTrack("x");
    engine.playNext(extra);

    engine.setShuffle(false);
    const view = snap();

    expect(ids(view.queue)).toEqual(["1", "x", "2", "3", "4", "5", "6"]);
    expect(view.currentIndex).toBe(0);
  });

  it(T_START_SHUFFLED, async () => {
    store.setState({ shuffle: true });
    const list = makePlaylist(30);
    await startAt(list, 12, "playlist:p1");

    const view = snap();
    expect(view.currentIndex).toBe(0);
    expect(view.currentTrack?.id).toBe("13");
    let heard = [view.currentTrack!.id];
    for (let n = 0; n < 29; n++) {
      await engine.skipNext();
      heard.push(snap().currentTrack!.id);
    }
    heard = [...new Set(heard)];
    expect(heard).toHaveLength(30);
  });

  it(T_NON_PLAYLIST, async () => {
    const list = makePlaylist(8);
    await startAt(list, 3, "album:a1");

    engine.setShuffle(true);
    const view = snap();

    expect(view.currentIndex).toBe(3);
    expect(ids(view.queue.slice(0, 4))).toEqual(["1", "2", "3", "4"]);
    expect([...ids(view.queue.slice(4))].sort()).toEqual(["5", "6", "7", "8"]);
  });

  it(T_FORGET_RADIO, async () => {
    const list = makePlaylist(8);
    await startAt(list, 3, "playlist:p1");
    await engine.playTrack(list[0], list.slice(0, 4), "radio:1");

    engine.setShuffle(true);
    const view = snap();

    expect(view.currentIndex).toBe(0);
    expect(view.queue.length).toBe(4);
  });

  it(T_LATE_TRACKS, async () => {
    const all = makePlaylist(250);
    await startAt(all.slice(0, 100), 10, "playlist:p1");
    engine.setShuffle(true);
    engine.syncPlaylistTracks("playlist:p1", all);

    const heard = [snap().currentTrack!.id];
    for (let n = 0; n < 249; n++) {
      await engine.skipNext();
      heard.push(snap().currentTrack!.id);
    }
    const uniqueHeard = new Set(heard);
    expect(uniqueHeard.size).toBe(250);
  });

  it(T_BIG_PLAYLIST, async () => {
    const list = makePlaylist(5000);
    await startAt(list, 4000, "playlist:big");

    const t0 = performance.now();
    engine.setShuffle(true);
    const spent = performance.now() - t0;
    const view = snap();

    expect(spent).toBeLessThan(50);
    expect(view.queue[0].id).toBe("4001");
    expect(view.queue.length).toBeLessThanOrEqual(101);
    expect(new Set(ids(view.queue)).size).toBe(view.queue.length);

    for (let n = 0; n < 150; n++) await engine.skipNext();
    const afterSkips = snap();
    expect(afterSkips.queue.length).toBeLessThan(400);
    expect(afterSkips.queue.length - afterSkips.currentIndex).toBeGreaterThan(
      1,
    );
    const distinctLater = new Set(ids(afterSkips.queue));
    expect(distinctLater.size).toBe(afterSkips.queue.length);

    engine.setShuffle(false);
    const finalView = snap();
    expect(finalView.queue.length).toBe(5000);
    expect(finalView.queue[finalView.currentIndex].id).toBe(
      afterSkips.currentTrack!.id,
    );
  });
});
