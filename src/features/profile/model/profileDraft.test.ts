import { it, expect, describe } from "vitest";
import * as draftModel from "./profileDraft";
import type { ProfileCard as Card } from "./types";

const {
  applyDraft: apply,
  draftChanges: changes,
  draftFromProfile: fromProfile,
  isDraftDirty: dirty,
  validateDraft: validate,
} = draftModel;

const EMPTY = "";
const SPACE = " ";
const SPACES = "   ";
const PADDED = "  New  ";
const TRIMMED = "New";
const UPPER_NAME = "New_Name";
const LOWER_NAME = "new_name";
const ONE = "a";
const BAD_USER = "a!";
const ABC = "abc";
const AVATAR = "avatar.webp";
const DISPLAY = "bystrak";
const HANDLE = "bystraksk";
const HELLO = "hello";
const HELLO_SPACE = "hello ";
const HI = "hi";
const X = "x";
const ERRORS = ["display_name_empty", "username_invalid", "bio_long"];

const BASE: Card = {
  bio: HELLO,
  avatarUrl: AVATAR,
  username: HANDLE,
  displayName: DISPLAY,
};

const SUITE = "profile draft";
const T_ROUND = "round-trips a profile with empty strings for missing fields";
const T_PREVIEW = "previews trimmed values";
const T_INVALID = "flags invalid input";
const T_CHANGED = "reports only the fields that changed";

describe(SUITE, () => {
  it(T_ROUND, () => {
    const result = fromProfile({
      displayName: ONE,
      username: ABC,
      avatarUrl: null,
    });
    expect(result).toMatchObject({ bio: EMPTY, avatarUrl: null });
  });

  it(T_PREVIEW, () => {
    const base = fromProfile(BASE);
    const shown = apply(BASE, {
      ...base,
      displayName: PADDED,
      username: UPPER_NAME,
      bio: SPACES,
    });
    expect(shown.displayName).toBe(TRIMMED);
    expect(shown.username).toBe(LOWER_NAME);
    expect(shown.bio).toBeNull();
  });

  it(T_INVALID, () => {
    const base = fromProfile(BASE);
    expect(validate(base)).toEqual([]);
    const bad = {
      ...base,
      displayName: SPACE,
      username: BAD_USER,
      bio: X.repeat(301),
    };
    expect(validate(bad)).toEqual(ERRORS);
  });

  it(T_CHANGED, () => {
    const start = fromProfile(BASE);
    expect(dirty(start, { ...start })).toBe(false);
    // trailing whitespace alone is ignored, while a fresh bio and a nulled avatar count
    expect(changes(start, { ...start, bio: HELLO_SPACE })).toEqual({});
    const next = { ...start, bio: HI, avatarUrl: null };
    expect(changes(start, next)).toEqual({ bio: HI, avatarUrl: null });
  });
});
