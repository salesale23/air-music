import { describe, expect, vi, it } from "vitest";
import {
  applyAudioSink as applySink,
  buildAudioOutputSnapshot as buildSnapshot,
  evaluateOutputChange as evalChange,
  stripDefaultPrefix as stripPrefix,
  SYSTEM_DEFAULT_DEVICE_ID as SYSTEM_DEFAULT,
} from "./audioOutput";

function deviceOf(
  kind: MediaDeviceKind,
  deviceId: string,
  label: string,
  groupId = "",
): MediaDeviceInfo {
  return {
    groupId,
    label,
    deviceId,
    kind,
    toJSON: () => ({ groupId, label, deviceId, kind }),
  };
}

const outcomeOf = (shouldPause: boolean, fallbackToDefault: boolean) => ({
  fallbackToDefault,
  shouldPause,
});

const sinkResult = (appliedDeviceId: string, fellBackToDefault: boolean) => ({
  appliedDeviceId,
  fellBackToDefault,
});

const COMMS_LABEL = "Communications - AirPods Pro";
const NOT_DEFAULT = { isSystemDefault: false };
const SPEAKERS_LABEL = { label: "Speakers (Realtek)" };

const SUITE = "audioOutput";
const T_STRIP = "strips localized default prefixes from labels";
const T_FILTER =
  "filters out inputs, communications, and marks the system default output";
const T_IGNORE =
  "ignores unrelated input/video device changes when on system default";
const T_PAUSE =
  "pauses when the system default output switches while on default";
const T_FALLBACK =
  "falls back to default and pauses when an explicitly selected device is unplugged";
const T_APPLY =
  "applies sinkId to both HTMLAudioElement and AudioContext and falls back on error";

describe(SUITE, () => {
  it(T_STRIP, () => {
    expect(stripPrefix("Default - Headphones (USB)")).toBe("Headphones (USB)");
    expect(stripPrefix("По умолчанию — Динамики")).toBe("Динамики");
  });

  it(T_FILTER, () => {
    const view = buildSnapshot([
      deviceOf("audioinput", "mic-1", "USB Mic", "g-mic"),
      deviceOf("videoinput", "cam-1", "Webcam", "g-cam"),
      deviceOf("audiooutput", "default", "Default - AirPods Pro", "g-airpods"),
      deviceOf("audiooutput", "communications", COMMS_LABEL, "g-airpods"),
      deviceOf("audiooutput", "dev-1", "AirPods Pro", "g-airpods"),
      deviceOf("audiooutput", "dev-2", "Speakers (Realtek)", "g-realtek"),
    ]);

    expect(view.defaultDeviceLabel).toBe("AirPods Pro");
    expect(view.devices).toHaveLength(2);
    expect(view.devices[0]).toMatchObject({
      isSystemDefault: true,
      label: "AirPods Pro",
      deviceId: "dev-1",
    });
    expect(view.devices[1]).toMatchObject({
      ...SPEAKERS_LABEL,
      ...NOT_DEFAULT,
      deviceId: "dev-2",
    });
  });

  it(T_IGNORE, () => {
    const before = buildSnapshot([
      deviceOf("audiooutput", "default", "Default - Speakers", "g-spk"),
      deviceOf("audiooutput", "dev-spk", "Speakers", "g-spk"),
    ]);
    const afterPlug = buildSnapshot([
      deviceOf("audioinput", "mic-new", "New Mic", "g-mic"),
      deviceOf("audiooutput", "default", "Default - Speakers", "g-spk"),
      deviceOf("audiooutput", "dev-spk", "Speakers", "g-spk"),
    ]);

    expect(evalChange(before, afterPlug, SYSTEM_DEFAULT)).toEqual(
      outcomeOf(false, false),
    );
  });

  it(T_PAUSE, () => {
    const before = buildSnapshot([
      deviceOf("audiooutput", "default", "Default - Headphones", "g-hp"),
      deviceOf("audiooutput", "dev-hp", "Headphones", "g-hp"),
      deviceOf("audiooutput", "dev-spk", "Speakers", "g-spk"),
    ]);
    const afterUnplug = buildSnapshot([
      deviceOf("audiooutput", "default", "Default - Speakers", "g-spk"),
      deviceOf("audiooutput", "dev-spk", "Speakers", "g-spk"),
    ]);

    expect(evalChange(before, afterUnplug, SYSTEM_DEFAULT)).toEqual(
      outcomeOf(true, false),
    );
  });

  it(T_FALLBACK, () => {
    const before = buildSnapshot([
      deviceOf("audiooutput", "default", "Default - Speakers", "g-spk"),
      deviceOf("audiooutput", "dev-hp", "Headphones", "g-hp"),
      deviceOf("audiooutput", "dev-spk", "Speakers", "g-spk"),
    ]);
    const afterUnplug = buildSnapshot([
      deviceOf("audiooutput", "default", "Default - Speakers", "g-spk"),
      deviceOf("audiooutput", "dev-spk", "Speakers", "g-spk"),
    ]);

    expect(evalChange(before, afterUnplug, "dev-hp")).toEqual(
      outcomeOf(true, true),
    );
    expect(evalChange(before, afterUnplug, "dev-spk")).toEqual(
      outcomeOf(false, false),
    );
  });

  it(T_APPLY, async () => {
    const setAudioSink = vi.fn(() => Promise.resolve(undefined));
    const setContextSink = vi.fn(() => Promise.resolve(undefined));
    const audio = { setSinkId: setAudioSink } as unknown as HTMLAudioElement;
    const ctx = { setSinkId: setContextSink } as unknown as AudioContext;

    const ok = await applySink(audio, ctx, "dev-2");
    expect(ok).toEqual(sinkResult("dev-2", false));
    expect(setAudioSink).toHaveBeenCalledWith("dev-2");
    expect(setContextSink).toHaveBeenCalledWith("dev-2");

    setAudioSink.mockRejectedValueOnce(new Error("NotFoundError"));
    const fallback = await applySink(audio, ctx, "gone-dev");
    expect(fallback).toEqual(sinkResult(SYSTEM_DEFAULT, true));
    expect(setAudioSink).toHaveBeenLastCalledWith("");
    expect(setContextSink).toHaveBeenLastCalledWith("");
  });
});
