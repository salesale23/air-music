import { describe, expect, it, beforeEach } from "vitest";
import { playerEngine as engine } from "./playerEngine";
import { usePlayerStore as store } from "../store/playerStore";
import { playerRuntime as runtime } from "./playerRuntime";

const snap = () => store.getState();
const FLAGS = { keepSpeedAcrossTracks: true };

const SUITE = "Speed and Pitch Engine";
const T_RATE_LINKED =
  "updates playback rate and recalculates pitch when linked";
const T_PITCH_LINKED =
  "updates pitch and recalculates playback rate when linked";
const T_UNLINKED_PITCH = "does not alter pitch when pitch is unlinked";
const T_UNLINKED_SPEED =
  "allows setting pitch independently when unlinked without changing speed";
const T_RELINK = "resyncs pitch to speed when relinking";
const T_RESET = "resets speed and pitch cleanly";
const T_AUDIO = "applies settings to audio element via PlayerRuntime";
const T_REVERB = "toggles and updates reverb settings cleanly";

describe(SUITE, () => {
  beforeEach(() => {
    store.setState({
      pitchSemitones: 0.0,
      ...FLAGS,
      playbackRate: 1.0,
      isPitchLinked: true,
    });
  });

  it(T_RATE_LINKED, () => {
    engine.setPlaybackRate(1.25);
    const view = snap();
    expect(view.playbackRate).toBe(1.25);
    // linked pitch for 1.25x lands near 3.9 semitones
    expect(view.pitchSemitones).toBeCloseTo(3.9, 1);
  });

  it(T_PITCH_LINKED, () => {
    engine.setPitchSemitones(3.9);
    const view = snap();
    // going back from 3.9 semitones gives roughly 1.25x speed
    expect(view.playbackRate).toBeCloseTo(1.25, 2);
    expect(view.pitchSemitones).toBe(3.9);
  });

  it(T_UNLINKED_PITCH, () => {
    engine.setIsPitchLinked(false);
    engine.setPlaybackRate(1.5);
    const view = snap();
    expect(view.playbackRate).toBe(1.5);
    expect(view.pitchSemitones).toBe(0);
    expect(view.isPitchLinked).toBe(false);
  });

  it(T_UNLINKED_SPEED, () => {
    engine.setIsPitchLinked(false);
    engine.setPlaybackRate(1.2);
    engine.setPitchSemitones(2.5);
    const view = snap();
    expect(view.playbackRate).toBe(1.2);
    expect(view.pitchSemitones).toBe(2.5);
    expect(view.isPitchLinked).toBe(false);
  });

  it(T_RELINK, () => {
    engine.setIsPitchLinked(false);
    engine.setPlaybackRate(1.25);
    engine.setPitchSemitones(0);
    engine.setIsPitchLinked(true);
    expect(snap().pitchSemitones).toBeCloseTo(3.9, 1);
  });

  it(T_RESET, () => {
    engine.setPlaybackRate(1.35);
    engine.resetSpeedAndPitch();
    const view = snap();
    expect(view.playbackRate).toBe(1.0);
    expect(view.pitchSemitones).toBe(0.0);
  });

  it(T_AUDIO, () => {
    if (!runtime) return;
    engine.setIsPitchLinked(true);
    engine.setPlaybackRate(1.25);

    const el = (runtime as any).audio as HTMLAudioElement;
    expect(el.playbackRate).toBe(1.25);
    expect(el.preservesPitch).toBe(false);

    engine.setIsPitchLinked(false);
    expect(el.preservesPitch).toBe(true);
  });

  it(T_REVERB, () => {
    engine.setIsReverbEnabled(true);
    engine.setReverbLevel(0.45);
    const view = snap();
    expect(view.isReverbEnabled).toBe(true);
    expect(view.reverbLevel).toBe(0.45);

    engine.setIsReverbEnabled(false);
    expect(store.getState().isReverbEnabled).toBe(false);
  });
});
