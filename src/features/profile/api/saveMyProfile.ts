import {
  api,
  ApiError,
  type MyProfileResponse,
  type ProfileIdentityFields,
  type ProfileIdentityInput,
  type ProfileMediaContentType,
  type ProfileMediaKind,
  isLocalOnlyBaseUrl,
  getAuthSession,
} from "@/shared/api";
import type { ProfileDraft } from "../model/profileDraft";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import type { ProfileCard } from "../model/types";

const FALLBACK_ERROR_KEY: ProfileSaveErrorKey = "save_failed";
const GIF_TYPE = "image/gif";

function translate(key: string): string {
  return createTranslatorSync(getStoredLocale())(key);
}

function electronAuth() {
  if (typeof window === "undefined") return undefined;
  return window.airElectron?.supabaseAuth;
}

/** the picked image files behind the draft's blob urls */
export interface ProfileImageFiles {
  avatarUrl?: File;
}

/** a save that failed for a reason the user can act on; messageKey is under profile.edit.errors */
export class ProfileSaveError extends Error {
  constructor(
    readonly messageKey: ProfileSaveErrorKey,
    options?: { cause?: unknown },
  ) {
    super(messageKey, options);
    this.name = "ProfileSaveError";
  }
}

export type ProfileSaveErrorKey =
  | "username_taken"
  | "username_invalid"
  | "bio_too_long"
  | "image_too_big"
  | "image_type"
  | "image_animated"
  | "media_unavailable"
  | "upload_failed"
  | "save_failed";

/** api error codes that mean something the user can fix, mapped to the editor's message keys */
const API_ERROR_KEYS: Record<string, ProfileSaveErrorKey | undefined> = {
  USERNAME_TAKEN: "username_taken",
  INVALID_USERNAME: "username_invalid",
  BIO_TOO_LONG: "bio_too_long",
  IMAGE_TOO_LARGE: "image_too_big",
  UNSUPPORTED_IMAGE: "image_type",
  ANIMATED_IMAGE_NOT_SUPPORTED: "image_animated",
  UPLOAD_MISMATCH: "upload_failed",
  UPLOAD_MISSING: "upload_failed",
  UPLOAD_NOT_FOUND: "upload_failed",
  MEDIA_UNAVAILABLE: "media_unavailable",
};

const ACCEPTED_IMAGE_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const MEDIA_TARGETS: { key: "avatarUrl"; kind: ProfileMediaKind }[] = [
  { key: "avatarUrl", kind: "avatar" },
];

/** the editor message key for a save that threw */
export function profileSaveErrorKey(error: unknown): ProfileSaveErrorKey {
  if (error instanceof ProfileSaveError) return error.messageKey;
  if (!(error instanceof ApiError)) return FALLBACK_ERROR_KEY;
  const animatedRejected =
    error.code === "UNSUPPORTED_IMAGE" && /animated/i.test(error.message);
  if (animatedRejected) return "image_animated";
  const known = error.code ? API_ERROR_KEYS[error.code] : undefined;
  return known ?? FALLBACK_ERROR_KEY;
}

/** what PATCH /v1/me/profile should get for these draft changes; null when nothing changed there */
export function identityInputOf(
  changes: Partial<ProfileDraft>,
): ProfileIdentityInput | null {
  const fields: ProfileIdentityInput = {};
  const { displayName, bio } = changes;
  if (displayName !== undefined) fields.displayName = displayName;
  if (bio !== undefined) fields.bio = bio || null;
  return Object.keys(fields).length ? fields : null;
}

/** the identity card fields of the profile as the api answered them */
export function cardFromIdentity(
  identity: ProfileIdentityFields,
): Partial<ProfileCard> {
  const discord = identity.discord;
  return {
    bio: identity.bio,
    links: discord ? { discord: `@${discord.username}` } : undefined,
    ...(identity.displayName ? { displayName: identity.displayName } : {}),
  };
}

/** presigned upload into the media bucket, then publish it as the avatar */
async function uploadImage(
  kind: ProfileMediaKind,
  file: File,
): Promise<string> {
  if (file.type === GIF_TYPE) throw new ProfileSaveError("image_animated");
  const contentType = file.type as ProfileMediaContentType;
  if (!ACCEPTED_IMAGE_TYPES.has(contentType)) {
    throw new ProfileSaveError("image_type");
  }

  const ticket = await api.createMediaUpload(kind, contentType, file.size);
  let response: Response;
  try {
    // the browser sets content-length itself and refuses it as a header
    response = await fetch(ticket.url, {
      method: ticket.method,
      headers: { "content-type": ticket.headers["content-type"] },
      body: file,
    });
  } catch (cause) {
    throw new ProfileSaveError("upload_failed", { cause });
  }
  if (!response.ok) throw new ProfileSaveError("upload_failed");

  const media = await api.finishMediaUpload(kind, ticket.uploadId);
  return media.url;
}

/** standalone build: claims the new username through Supabase, or throws the api's refusal */
async function claimLocalUsername(
  username: string,
  saved: Partial<ProfileCard>,
): Promise<void> {
  const auth = electronAuth();
  if (!auth?.claimUsername) return;
  const claim = await auth.claimUsername(username.trim().toLowerCase());
  if (claim.ok) {
    if (claim.username) saved.username = claim.username;
    return;
  }
  if (claim.code === "username_taken") {
    throw new ApiError(
      409,
      translate("errors.auth.username_taken"),
      "USERNAME_TAKEN",
    );
  }
  if (claim.code === "invalid_username") {
    throw new ApiError(
      400,
      translate("errors.auth.invalid_username"),
      "INVALID_USERNAME",
    );
  }
  // profiles table not set up yet: fall through to local-only save
  // so editing display name/bio still works before the migration runs
}

/** standalone build: stores the display name in profiles and Auth metadata */
async function renameLocalDisplayName(
  displayName: string,
  saved: Partial<ProfileCard>,
): Promise<void> {
  const auth = electronAuth();
  if (!auth?.setDisplayName) {
    throw new ApiError(
      503,
      translate("errors.auth.display_name_unavailable"),
      "PROFILE_UPDATE_FAILED",
    );
  }
  const renamed = await auth.setDisplayName(displayName.trim());
  if (!renamed.ok) {
    throw new ApiError(
      400,
      renamed.error ?? translate("errors.auth.display_name_failed"),
      "PROFILE_UPDATE_FAILED",
    );
  }
  saved.displayName = displayName;
}

/** keeps the local session user in step with the saved fields; never fails the save */
async function mirrorSessionUser(saved: Partial<ProfileCard>): Promise<void> {
  try {
    const session = getAuthSession();
    if (!session?.user) return;
    const { setAuthSession } = await import("@/shared/api/auth-session");
    const user: Record<string, unknown> = { ...session.user };
    if (saved.displayName !== undefined) user.displayName = saved.displayName;
    if (saved.username !== undefined) user.username = saved.username;
    setAuthSession({ ...session, user } as never);
  } catch {
    /* session mirror is best-effort */
  }
}

/**
 * Standalone build: no profile server. Username changes go through the Supabase
 * profiles claim (unique, case-insensitive); display name goes to BOTH
 * profiles.display_name and Auth metadata (setDisplayName) and a failure throws
 * so the editor shows an error. The rest persists onto the local session user
 * so the profile card reflects them at once.
 */
async function saveLocalProfile(
  changes: Partial<ProfileDraft>,
  saved: Partial<ProfileCard>,
): Promise<void> {
  if (changes.username !== undefined) {
    await claimLocalUsername(changes.username, saved);
  }
  if (changes.displayName !== undefined) {
    await renameLocalDisplayName(changes.displayName, saved);
  }
  if (changes.username !== undefined && saved.username === undefined) {
    saved.username = changes.username;
  }
  if (changes.bio !== undefined) saved.bio = changes.bio;
  await mirrorSessionUser(saved);
}

/**
 * Sends the editor's changes to the api, each part to its endpoint: the identity card
 * (PATCH /v1/me/profile), the username (PUT /v1/me/username) and the avatar
 * (/v1/me/media/:kind). Answers the card fields as the server now has them. A failure throws
 * with the api error kept; parts sent before it stay saved, and saving again resends them as is.
 */
export async function saveMyProfile(
  changes: Partial<ProfileDraft>,
  files: ProfileImageFiles,
): Promise<Partial<ProfileCard>> {
  const saved: Partial<ProfileCard> = {};

  if (isLocalOnlyBaseUrl()) {
    await saveLocalProfile(changes, saved);
    return saved;
  }

  const identity = identityInputOf(changes);
  if (identity) {
    const answer: MyProfileResponse = await api.saveProfileIdentity(identity);
    Object.assign(saved, cardFromIdentity(answer.identity));
  }

  if (changes.username !== undefined) {
    const user = await api.changeUsername(changes.username);
    saved.username = user.username ?? changes.username;
  }

  for (const target of MEDIA_TARGETS) {
    const value = changes[target.key];
    if (value === undefined) continue;
    const kind = target.kind;
    if (value === null) {
      await api.removeMedia(kind);
      saved[target.key] = null;
      continue;
    }
    const file = files[target.key];
    if (file) saved[target.key] = await uploadImage(kind, file);
  }

  return saved;
}
