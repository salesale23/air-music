import type { PublicUser } from "../model/types";

// Token separating the local part from the domain in an email address.
const EMAIL_DOMAIN_SEPARATOR = "@";
const LOCAL_PART_INDEX = 0;

function localPart(email: string | undefined): string | undefined {
  return email?.split(EMAIL_DOMAIN_SEPARATOR)[LOCAL_PART_INDEX];
}

export function userDisplayName(
  user:
    | Partial<Pick<PublicUser, "displayName" | "username" | "email">>
    | null
    | undefined,
): string | undefined {
  if (user?.displayName) return user.displayName;
  if (user?.username) return user.username;
  const fromEmail = localPart(user?.email);
  if (fromEmail) return fromEmail;
  return undefined;
}
