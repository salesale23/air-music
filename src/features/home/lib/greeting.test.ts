import { it, expect, describe } from "vitest";
import * as greeting from "./greeting";
import { createTranslatorSync as translator } from "@/languages/translator";

const { formatGreeting: format, greetingBucketForHour: bucketFor } = greeting;

const NIGHT = "nocturnal";
const MORNING = "morning";
const AFTERNOON = "afternoon";
const EVENING = "evening";
const NAME = "Dope";
const BLANK = "  ";
const EN = "en";
const RO = "ro";
const MORNING_HELLO = "Morning";
const AFTERNOON_HELLO = "Afternoon, Dope";
const NIGHT_HELLO = "Still awake, Dope?";
const RO_HELLO = "Bună ziua, Dope";

const BUCKETS = [
  [0, NIGHT],
  [4, NIGHT],
  [5, MORNING],
  [11, MORNING],
  [12, AFTERNOON],
  [16, AFTERNOON],
  [17, EVENING],
  [21, EVENING],
  [22, NIGHT],
  [23, NIGHT],
] as const;

const SUITE_BUCKETS = "greetingBucketForHour";
const SUITE_FORMAT = "formatGreeting";
const T_BUCKET = "hour %s is %s";
const T_NAME = "includes the user name";
const T_SIGNED_OUT = "omits the name when signed out";
const T_LOCALE = "uses the active locale pack";

const at = (hour: number) => new Date(2026, 0, 1, hour);

describe(SUITE_BUCKETS, () => {
  it.each(BUCKETS)(T_BUCKET, (hour, bucket) => {
    expect(bucketFor(hour)).toBe(bucket);
  });
});

describe(SUITE_FORMAT, () => {
  const t = translator(EN);
  it(T_NAME, () => {
    expect(format(NAME, at(13), t)).toBe(AFTERNOON_HELLO);
    expect(format(NAME, at(2), t)).toBe(NIGHT_HELLO);
  });
  it(T_SIGNED_OUT, () => {
    expect(format(null, at(8), t)).toBe(MORNING_HELLO);
    expect(format(BLANK, at(8), t)).toBe(MORNING_HELLO);
  });
  it(T_LOCALE, () => {
    const tRo = translator(RO);
    expect(format(NAME, at(13), tRo)).toBe(RO_HELLO);
  });
});
