import { describe, expect, it, beforeEach } from "vitest";
import {
  forgetRadioOrigins as clearOrigins,
  radioPlayContext as contextFor,
  rememberRadioOrigin as tagOrigin,
  waveBatchOf as batchFor,
} from "./radioOrigin";

const SUITE = "radio origin";
const T_RADIO = "tags a radio play with the station that served the track";
const T_SEED = "keeps the seed context for tracks no station served";
const T_OUTSIDE = "leaves plays outside radio untouched";
const T_WAVE = "tags a wave play with the batch that served the track";
const T_WAVE_KEEP = "keeps the wave context for tracks no batch served";
const T_BATCH = "names the wave batch of a served track and nothing else";
const T_LATEST = "uses the latest station when a track is served again";

describe(SUITE, () => {
  beforeEach(() => clearOrigins());

  it(T_RADIO, () => {
    tagOrigin(["a", "b"], "air:station-1");
    expect(contextFor({ type: "radio", id: "seed" }, "a")).toEqual({
      type: "radio",
      id: "air:station-1",
    });
  });

  it(T_SEED, () => {
    expect(contextFor({ type: "radio", id: "seed" }, "seed")).toEqual({
      type: "radio",
      id: "seed",
    });
  });

  it(T_OUTSIDE, () => {
    tagOrigin(["a"], "air:station-1");
    expect(contextFor({ type: "playlist", id: "p1" }, "a")).toEqual({
      type: "playlist",
      id: "p1",
    });
    expect(contextFor(undefined, "a")).toBeUndefined();
  });

  it(T_WAVE, () => {
    tagOrigin(["a"], "wave:batch-1");
    expect(contextFor({ type: "wave", id: "client-uuid" }, "a")).toEqual({
      type: "wave",
      id: "batch-1",
    });
  });

  it(T_WAVE_KEEP, () => {
    tagOrigin(["a"], "air:station-1");
    expect(contextFor({ type: "wave", id: "client-uuid" }, "a")).toEqual({
      type: "wave",
      id: "client-uuid",
    });
    expect(contextFor({ type: "wave", id: "client-uuid" }, "z")).toEqual({
      type: "wave",
      id: "client-uuid",
    });
  });

  it(T_BATCH, () => {
    tagOrigin(["a"], "wave:batch-1");
    tagOrigin(["b"], "air:station-1");
    expect(batchFor("a")).toBe("batch-1");
    expect(batchFor("b")).toBeUndefined();
    expect(batchFor("z")).toBeUndefined();
  });

  it(T_LATEST, () => {
    tagOrigin(["a"], "youtube:seed");
    tagOrigin(["a"], "air:station-2");
    expect(contextFor({ type: "radio" }, "a")?.id).toBe("air:station-2");
  });
});
