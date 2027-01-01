import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "@/languages";
import { ImageFileInput, showToast } from "@/shared/ui";
import { useUsernameAvailability } from "@/features/auth";
import {
  applyDraft,
  draftChanges,
  draftFromProfile,
  isDraftDirty,
  validateDraft,
  type ProfileDraft,
} from "../../model/profileDraft";
import type { ProfileCard } from "../../model/types";
import {
  profileSaveErrorKey,
  type ProfileImageFiles,
} from "../../api/saveMyProfile";

/** the largest avatar file the server accepts (8 MB) */
const IMAGE_MAX_BYTES = {
  avatarUrl: 8 * 1024 * 1024,
} as const;

const ACCEPTED_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);
const ANIMATED_TYPE = "image/gif";
const AVATAR_TARGET = "avatarUrl";

/**
 * Saves the editor; throw to keep it open. `files` are the picked images behind the draft's
 * blob urls, for the fields that changed to one.
 */
export type ProfileSaveHandler = (
  changes: Partial<ProfileDraft>,
  draft: ProfileDraft,
  files: ProfileImageFiles,
) => Promise<void> | void;

type ImageTarget = "avatarUrl";

interface RejectedPick {
  key: string;
  description?: string;
}

/** why a picked file cannot be used as the avatar, if it cannot */
function rejectPick(file: File, target: ImageTarget): RejectedPick | null {
  if (file.type === ANIMATED_TYPE) {
    return { key: "profile.edit.errors.image_animated" };
  }
  if (!ACCEPTED_TYPES.has(file.type)) {
    return { key: "profile.edit.errors.image_type" };
  }
  if (file.size > IMAGE_MAX_BYTES[target]) {
    return { key: "profile.edit.image_too_big", description: file.name };
  }
  return null;
}

/**
 * Draft state behind the edit panel. Picked images live as blob urls until the
 * editor closes; the caller decides how to upload them on save.
 */
export function useProfileEditor(
  profile: ProfileCard,
  onSave: ProfileSaveHandler | undefined,
) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [initial, setInitial] = useState<ProfileDraft | null>(null);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [saving, setSaving] = useState(false);
  // blob url of each picked image -> the file itself, uploaded on save
  const blobs = useRef(new Map<string, File>());
  const inputRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<ImageTarget>(AVATAR_TARGET);

  const dropBlobs = useCallback((keep: (string | null)[] = []) => {
    for (const url of blobs.current.keys()) {
      if (keep.includes(url)) continue;
      URL.revokeObjectURL(url);
      blobs.current.delete(url);
    }
  }, []);

  // picked blobs never outlive the editor
  useEffect(() => () => dropBlobs(), [dropBlobs]);

  const start = useCallback(() => {
    const snapshot = draftFromProfile(profile);
    setInitial(snapshot);
    setDraft(snapshot);
    setEditing(true);
  }, [profile]);

  const cancel = useCallback(() => {
    if (saving) return;
    setEditing(false);
    setDraft(null);
    setInitial(null);
    dropBlobs();
  }, [dropBlobs, saving]);

  const change = useCallback((patch: Partial<ProfileDraft>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const oldAvatar = prev.avatarUrl;
      const swapsAvatar = "avatarUrl" in patch && oldAvatar !== patch.avatarUrl;
      if (swapsAvatar && oldAvatar && blobs.current.has(oldAvatar)) {
        URL.revokeObjectURL(oldAvatar);
        blobs.current.delete(oldAvatar);
      }
      return { ...prev, ...patch };
    });
  }, []);

  const openPicker = useCallback((target: ImageTarget) => {
    targetRef.current = target;
    inputRef.current?.click();
  }, []);

  const handleFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const target = targetRef.current;
      const rejection = rejectPick(file, target);
      if (rejection) {
        const options = rejection.description
          ? { description: rejection.description }
          : undefined;
        showToast(t(rejection.key), "error", options);
        return;
      }
      const url = URL.createObjectURL(file);
      blobs.current.set(url, file);
      change({ [target]: url });
    },
    [change, t],
  );

  const nameEdited =
    draft !== null &&
    initial !== null &&
    draft.username.trim() !== initial.username;
  const availability = useUsernameAvailability(
    draft?.username ?? "",
    editing && nameEdited,
  );
  const errors = useMemo(() => (draft ? validateDraft(draft) : []), [draft]);
  const dirty =
    draft !== null && initial !== null && isDraftDirty(initial, draft);
  const nameBlocked = availability === "taken" || availability === "checking";
  const canSave =
    dirty && errors.length === 0 && !saving && (!nameEdited || !nameBlocked);

  const collectFiles = useCallback(
    (changes: Partial<ProfileDraft>): ProfileImageFiles => {
      const picked: ProfileImageFiles = {};
      const avatarBlob = changes.avatarUrl
        ? blobs.current.get(changes.avatarUrl)
        : undefined;
      if (avatarBlob) picked.avatarUrl = avatarBlob;
      return picked;
    },
    [],
  );

  const save = useCallback(async () => {
    if (!draft || !initial || !canSave) return;
    setSaving(true);
    try {
      const changes = draftChanges(initial, draft);
      await onSave?.(changes, draft, collectFiles(changes));
      dropBlobs([draft.avatarUrl]);
      // the saved images now belong to the caller, not to this editor session
      blobs.current.clear();
      setEditing(false);
      setDraft(null);
      setInitial(null);
    } catch (error) {
      const key = `profile.edit.errors.${profileSaveErrorKey(error)}`;
      showToast(t(key), "error");
    } finally {
      setSaving(false);
    }
  }, [canSave, collectFiles, draft, dropBlobs, initial, onSave, t]);

  const preview = useMemo(
    () => (draft ? applyDraft(profile, draft) : profile),
    [draft, profile],
  );

  const fileInput = <ImageFileInput inputRef={inputRef} onPick={handleFile} />;

  return {
    editing,
    draft,
    preview,
    errors,
    usernameStatus: nameEdited ? availability : "idle",
    saving,
    canSave,
    start,
    cancel,
    change,
    save,
    pickAvatar: () => openPicker(AVATAR_TARGET),
    fileInput,
  } as const;
}
