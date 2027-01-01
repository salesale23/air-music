import { UserAvatar } from "@/shared/ui";

export interface ProfileAvatarProps {
  displayName?: string | null;
  username?: string | null;
  title?: string | null;
  avatarUrl?: string | null;
}

// Avatar dimensions, surface class and pattern for stripping leading @ signs.
const AVATAR_SIZE = 48;
const AVATAR_CLASS = "shrink-0 rounded-full border-0 bg-fill-strong";
const LEADING_AT = /^@+/;
const NO_MATCH = "";

function resolveName(
  displayName: string | null | undefined,
  username: string | null | undefined,
  title: string | null | undefined,
): string | null | undefined {
  if (displayName) return displayName;
  if (username) return username;
  return title?.replace(LEADING_AT, NO_MATCH);
}

export function ProfileAvatar({
  displayName,
  username,
  title,
  avatarUrl,
}: ProfileAvatarProps) {
  const name = resolveName(displayName, username, title);
  const user = {
    displayName: name,
    username,
    avatarUrl: avatarUrl || null,
  };
  return <UserAvatar user={user} size={AVATAR_SIZE} className={AVATAR_CLASS} />;
}
