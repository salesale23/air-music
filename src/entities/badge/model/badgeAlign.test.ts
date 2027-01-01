import { it, expect, describe } from "vitest";
import { badgeAlignOf as alignOf } from "./badgeAlign";

const LOW = "x";
const CAP = "cap";
const SUITE = "badgeAlignOf";
const T_LOWER = "meets the lowercase letters beside a name with nothing tall";
const T_CAPS =
  "meets the capitals beside capitals, digits, tall lowercase or other scripts";

const lowercase = ["veyonn", "марго", "sun_moon"];
const tall = ["Veyonn", "123", "kira", "бабочка", "杏里", ""];

describe(SUITE, () => {
  it(T_LOWER, () => {
    for (const name of lowercase) {
      expect(alignOf(name)).toBe(LOW);
    }
  });

  it(T_CAPS, () => {
    for (const name of tall) {
      expect(alignOf(name)).toBe(CAP);
    }
  });
});
