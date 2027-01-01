import { it, expect, describe } from "vitest";
import * as pin from "./lyricsTopPin";

const {
  FRESH_TRACK_MS: FRESH,
  TOP_PIN_MAX_MS: PIN_MAX,
  shouldReleaseTopPin: releasePin,
  startsPinnedToTop: startsPinned,
} = pin;

const LOADING = "loading";
const PLAYING = "playing";
const PAUSED = "paused";
const SUITE = "lyrics pin to top on a new song";
const T_START =
  "pins a song that is loading or just started, not one opened mid-song";
const T_HOLDS =
  "holds while the audio element still carries the previous song's position";
const T_FOLLOW = "lets lyrics follow once the new song plays from its start";
const T_FOREVER = "never stays pinned forever";

const OLD_POSITION = 150_000;
const SHORT_PIN = 300;

const base = {
  status: LOADING,
  audioPaused: true,
  audioTimeMs: OLD_POSITION,
  pinnedForMs: SHORT_PIN,
};

describe(SUITE, () => {
  it(T_START, () => {
    expect(startsPinned(LOADING, 95_000)).toBe(true);
    expect(startsPinned(PLAYING, 400)).toBe(true);
    expect(startsPinned(PLAYING, 95_000)).toBe(false);
    expect(startsPinned(PAUSED, 60_000)).toBe(false);
  });

  it(T_HOLDS, () => {
    expect(releasePin({ ...base })).toBe(false);
    expect(releasePin({ ...base, status: PLAYING, audioPaused: false })).toBe(
      false,
    );
  });

  it(T_FOLLOW, () => {
    const playing = { ...base, status: PLAYING, audioPaused: false };
    expect(releasePin({ ...playing, audioTimeMs: 120, pinnedForMs: 500 })).toBe(
      true,
    );
    expect(
      releasePin({ ...playing, audioTimeMs: FRESH + 1, pinnedForMs: 500 }),
    ).toBe(false);
  });

  it(T_FOREVER, () => {
    expect(
      releasePin({
        ...base,
        status: PAUSED,
        audioTimeMs: 0,
        pinnedForMs: PIN_MAX + 1,
      }),
    ).toBe(true);
  });
});
