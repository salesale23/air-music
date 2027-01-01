import { it, expect, describe, afterEach } from "vitest";
import * as romanization from "./romanizationStore";

const store = romanization.useRomanizationStore;
const SUITE = "romanizationStore buggy default";
const T_DEFAULT = "defaults to off";
const T_INSTANT = "set/toggle are instant (no warning logic in the store)";
const T_PERSIST = "persists as version 2 under the same storage key";
const T_MIGRATE = "has no persist migrate (independent store)";
const STORAGE_KEY = "air_romanization_settings_v1";
const enabled = () => store.getState().romanizedLyricsEnabled;

afterEach(() => {
  store.getState().setRomanizedLyricsEnabled(false);
});

describe(SUITE, () => {
  it(T_DEFAULT, () => {
    expect(enabled()).toBe(false);
  });

  it(T_INSTANT, () => {
    const {
      setRomanizedLyricsEnabled: setEnabled,
      toggleRomanizedLyrics: toggle,
    } = store.getState();
    setEnabled(true);
    expect(enabled()).toBe(true);
    toggle();
    expect(enabled()).toBe(false);
  });

  it(T_PERSIST, () => {
    const options = store.persist.getOptions();
    expect(options.version).toBe(2);
    expect(options.name).toBe(STORAGE_KEY);
  });

  it(T_MIGRATE, () => {
    expect(store.persist.getOptions().migrate).toBeUndefined();
  });
});
