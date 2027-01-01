import { openShare } from "@/features/share/store/shareStore";

/**
 * Share callback for a profile link: copies a link that opens the profile by
 * username. Undefined when the account has no username yet or the clipboard
 * is unavailable.
 */
export function profileShareHandler(
  username: string | null | undefined,
  displayName: string | null | undefined,
  failureMessage: () => string,
): (() => void) | undefined {
  const handle = username ?? "";
  if (!handle || !navigator.clipboard) return undefined;

  return () => {
    openShare(
      {
        kind: "profile",
        itemId: handle,
        title: displayName || handle,
        subtitle: `@${handle}`,
      },
      failureMessage(),
    );
  };
}
