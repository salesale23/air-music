import { it, expect, describe } from "vitest";
import { trackCountFrom as countFrom } from "../src/mappers/collection";

const ALBUM_HEADER = "4 songs • 15 minutes";
const SINGLE_HEADER = "1 song • 3 minutes, 32 seconds";
const THOUSANDS = "1,204 tracks";
const NO_COUNT = "12,345 views";
const SUITE = "trackCountFrom";
const T_ALBUM = "reads the song count of an album header";
const T_THOUSANDS = "reads a track count with thousands separators";
const T_NONE = "is undefined without a count";

const runsOf = (text: string) => ({ runs: [{ text }] });

describe(SUITE, () => {
  it(T_ALBUM, () => {
    expect(countFrom(runsOf(ALBUM_HEADER))).toBe(4);
    expect(countFrom(runsOf(SINGLE_HEADER))).toBe(1);
  });

  it(T_THOUSANDS, () => {
    expect(countFrom(runsOf(THOUSANDS))).toBe(1204);
  });

  it(T_NONE, () => {
    expect(countFrom(runsOf(NO_COUNT))).toBeUndefined();
    expect(countFrom(undefined)).toBeUndefined();
  });
});
