import { it, expect, describe } from "vitest";
import { toMaxQualityAvatarUrl as upgrade } from "./media";

const artwork = "https://images.genius.com/abc12345.640x640x1.jpg";
const plain = "https://example.com/avatar.png";
const g1 = "https://lh3.googleusercontent.com/a/abc123def456=w512-h512-l90-rj";
const g2 = "https://lh3.googleusercontent.com/a/abc123def456=s0";
const gg1 = "https://yt3.ggpht.com/a/abc123def456=s88-c-k-c0x00ffffff-no-rj";
const gg2 = "https://yt3.ggpht.com/a/abc123def456=s0";
const yt1 = "https://yt3.googleusercontent.com/a/abc123def456";
const yt2 = "https://yt3.googleusercontent.com/a/abc123def456=s0";

const SUITE = "toMaxQualityAvatarUrl";
const T_EMPTY = "returns empty string for empty input";
const T_NON_GOOGLE = "leaves non-google/youtube urls unchanged";
const T_GOOGLE =
  "upgrades googleusercontent.com width/height formatted avatars to =s0";
const T_GGPHT = "upgrades yt3.ggpht.com scale formatted avatars to =s0";
const T_APPEND = "appends =s0 when no parameter suffix is present";
const T_RETAIN = "retains =s0 if already at maximum quality";

describe(SUITE, () => {
  it(T_EMPTY, () => {
    expect(upgrade(undefined)).toBe("");
    expect(upgrade("")).toBe("");
  });

  it(T_NON_GOOGLE, () => {
    expect(upgrade(artwork)).toBe(artwork);
    expect(upgrade(plain)).toBe(plain);
  });

  it(T_GOOGLE, () => {
    expect(upgrade(g1)).toBe(g2);
  });

  it(T_GGPHT, () => {
    expect(upgrade(gg1)).toBe(gg2);
  });

  it(T_APPEND, () => {
    expect(upgrade(yt1)).toBe(yt2);
  });

  it(T_RETAIN, () => {
    expect(upgrade(gg2)).toBe(gg2);
  });
});
