import { describe, expect, it, beforeEach } from "vitest";
import type { Track as Song } from "@/shared/types";
import { usePlayerStore as store } from "../store/playerStore";
import { FLAT_EQ as FLAT } from "./equalizer";
import { playerEngine as engine } from "./playerEngine";
import * as rules from "./trackAudioOverrides";
import type { TrackAudioOverrides as Overrides } from "./trackAudioOverrides";

const BASE_EQ = rules.DEFAULT_EQ;
const BASE_SPEED_PITCH = rules.DEFAULT_SPEED_PITCH;
const MAX_OVERRIDES = rules.MAX_TRACK_AUDIO_OVERRIDES;
const normalizeOverrides = rules.normalizeTrackAudioOverrides;
const upsertSpeedPitch = rules.upsertTrackSpeedPitchOverride;

const FLAGS = { isReverbEnabled: false, keepSpeedAcrossTracks: true };

const now = () => store.getState();

const titleOf = (id: string) => `Track ${id}`;

function trackOf(id: string): Song {
  return {
    playCount: 0,
    coverUrl: "",
    durationMs: 180_000,
    artists: "Artist",
    title: titleOf(id),
    id,
  };
}

function resetPlayer() {
  store.setState({
    trackAudioOverrides: {},
    globalEq: { ...BASE_EQ, eqGains: [...FLAT] },
    globalSpeedPitch: { ...BASE_SPEED_PITCH },
    eqGains: [...FLAT],
    isEqEnabled: false,
    reverbLevel: 0.35,
    ...FLAGS,
    isPitchLinked: true,
    pitchSemitones: 0,
    playbackRate: 1,
    currentTrack: null,
  });
}

const SUITE = "trackAudioOverrides";
const T_SPEED_PITCH =
  "saves and restores per-track speed/pitch without mutating global settings";
const T_KEEP_OFF =
  "applies saved speed/pitch even when keepSpeedAcrossTracks is false";
const T_EQ = "saves and restores per-track EQ independently from speed/pitch";
const T_UNSAVED =
  "deletes override when unsaved and keeps live audio synced to global";
const T_NORMALIZE = "normalizes invalid entries and caps override count";

describe(SUITE, () => {
  beforeEach(resetPlayer);

  it(T_SPEED_PITCH, () => {
    const first = trackOf("a");
    const second = trackOf("b");

    now().setCurrentTrack(first, 0);
    engine.setPlaybackRate(0.85);
    engine.setIsReverbEnabled(true);
    engine.setReverbLevel(0.6);
    engine.setTrackSpeedPitchSaved(true);

    expect(now().globalSpeedPitch.playbackRate).toBe(0.85);

    engine.setPlaybackRate(0.8);
    expect(now().globalSpeedPitch.playbackRate).toBe(0.85);
    expect(now().trackAudioOverrides["a"]?.speedPitch?.playbackRate).toBe(0.8);

    now().setCurrentTrack(second, 1);
    now().applyTrackAudioSettings(second.id, true);

    expect(now().playbackRate).toBe(0.85);
    expect(now().isReverbEnabled).toBe(true);

    now().setCurrentTrack(first, 0);
    now().applyTrackAudioSettings(first.id, true);

    expect(now().playbackRate).toBe(0.8);
    expect(now().reverbLevel).toBe(0.6);
  });

  it(T_KEEP_OFF, () => {
    const first = trackOf("a");
    const second = trackOf("b");

    now().setKeepSpeedAcrossTracks(false);
    now().setCurrentTrack(first, 0);
    engine.setPlaybackRate(1.25);
    engine.setTrackSpeedPitchSaved(true);

    now().setCurrentTrack(second, 1);
    now().applyTrackAudioSettings(second.id, true);
    expect(now().playbackRate).toBe(1);
    expect(now().pitchSemitones).toBe(0);

    now().setCurrentTrack(first, 0);
    now().applyTrackAudioSettings(first.id, true);
    expect(now().playbackRate).toBe(1.25);
  });

  it(T_EQ, () => {
    const first = trackOf("a");
    const second = trackOf("b");
    const bassCurve: number[] = [4, 3, 2, 0, 0, 0, 0, 0, 0, 0];

    now().setCurrentTrack(first, 0);
    engine.setIsEqEnabled(true);
    engine.setEqGains(bassCurve);
    engine.setTrackEqSaved(true);

    now().setCurrentTrack(second, 1);
    now().applyTrackAudioSettings(second.id, true);
    expect(now().isEqEnabled).toBe(true);
    expect(now().eqGains).toEqual(bassCurve);

    engine.setIsEqEnabled(false);
    engine.setEqGains([...FLAT]);

    now().setCurrentTrack(first, 0);
    now().applyTrackAudioSettings(first.id, true);
    expect(now().isEqEnabled).toBe(true);
    expect(now().eqGains).toEqual(bassCurve);
    expect(now().trackAudioOverrides["a"]?.speedPitch).toBeUndefined();
  });

  it(T_UNSAVED, () => {
    const first = trackOf("a");
    now().setCurrentTrack(first, 0);
    engine.setPlaybackRate(1.3);
    engine.setTrackSpeedPitchSaved(true);
    expect(now().trackAudioOverrides["a"]).toBeDefined();

    engine.setTrackSpeedPitchSaved(false);
    expect(now().trackAudioOverrides["a"]).toBeUndefined();
    expect(now().globalSpeedPitch.playbackRate).toBe(1.3);
  });

  it(T_NORMALIZE, () => {
    const cleaned = normalizeOverrides({
      bad: null,
      empty: { updatedAt: 10 },
      valid: {
        eq: { eqGains: [1, 2, 3], isEqEnabled: true },
        updatedAt: 50,
      },
    });
    expect(cleaned.bad).toBeUndefined();
    expect(cleaned.empty).toBeUndefined();
    expect(cleaned.valid?.eq?.eqGains).toHaveLength(10);

    let many: Overrides = {};
    for (let i = 0; i < MAX_OVERRIDES + 5; i++) {
      many = upsertSpeedPitch(many, `t-${i}`, BASE_SPEED_PITCH);
    }
    expect(Object.keys(many)).toHaveLength(MAX_OVERRIDES);
  });
});
