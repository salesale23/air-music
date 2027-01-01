import type { ProfileCard } from "./types";

// the api's limits (PATCH /v1/me/profile): name 64, bio 300 after trimming
export const DISPLAY_NAME_MAX = 64;
export const BIO_MAX = 300;
const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
const TEXT_FIELDS = ["displayName", "username", "bio", "avatarUrl"] as const;

/** everything the edit panel can change, kept flat so inputs bind straight to it */
export interface ProfileDraft {
  displayName: string;
  username: string;
  bio: string;
  avatarUrl: string | null;
}

export type ProfileDraftError =
  "display_name_empty" | "display_name_long" | "username_invalid" | "bio_long";

export function draftFromProfile(profile: ProfileCard): ProfileDraft {
  return {
    displayName: profile.displayName ?? "",
    username: profile.username ?? "",
    bio: profile.bio ?? "",
    avatarUrl: profile.avatarUrl ?? null,
  };
}

/** the profile as it will look once the draft is saved, for the live preview */
export function applyDraft(
  profile: ProfileCard,
  draft: ProfileDraft,
): ProfileCard {
  const trimmedName = draft.displayName.trim();
  const trimmedUsername = draft.username.trim().toLowerCase();
  const trimmedBio = draft.bio.trim();
  return {
    ...profile,
    displayName: trimmedName || profile.displayName,
    username: trimmedUsername || profile.username,
    bio: trimmedBio || null,
    avatarUrl: draft.avatarUrl,
  };
}

export function validateDraft(draft: ProfileDraft): ProfileDraftError[] {
  const errors: ProfileDraftError[] = [];

  const name = draft.displayName.trim();
  if (name.length === 0) {
    errors.push("display_name_empty");
  } else if (name.length > DISPLAY_NAME_MAX) {
    errors.push("display_name_long");
  }

  const username = draft.username.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username)) errors.push("username_invalid");

  if (draft.bio.trim().length > BIO_MAX) errors.push("bio_long");

  return errors;
}

export function isDraftDirty(a: ProfileDraft, b: ProfileDraft): boolean {
  return TEXT_FIELDS.some((field) => a[field] !== b[field]);
}

/** the fields that changed between the saved profile and the draft, trimmed */
export function draftChanges(
  initial: ProfileDraft,
  draft: ProfileDraft,
): Partial<ProfileDraft> {
  const changes: Partial<ProfileDraft> = {};

  const displayName = draft.displayName.trim();
  if (displayName !== initial.displayName) changes.displayName = displayName;

  const username = draft.username.trim().toLowerCase();
  if (username !== initial.username) changes.username = username;

  const bio = draft.bio.trim();
  if (bio !== initial.bio) changes.bio = bio;

  if (draft.avatarUrl !== initial.avatarUrl) {
    changes.avatarUrl = draft.avatarUrl;
  }
  return changes;
}
