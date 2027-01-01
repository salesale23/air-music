import { useState } from "react";
import { UserAvatar } from "@/shared/ui";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import { useTranslation } from "@/languages";
import { useAuthStore, SignOutDialog } from "@/features/auth";
import {
  shouldAskBeforeSignOut,
  useSavedTracksStore,
} from "@/features/library/saved";
import { userDisplayName } from "@/entities/user";

interface SettingsUserFooterProps {
  onClose: () => void;
}

interface AccountIdentity {
  username?: string | null;
  email?: string | null;
}

const AVATAR_SIZE = 32;
const SIGN_OUT_ICON_SIZE = 18;
const FOOTER_CLASS =
  "shrink-0 border-t border-rd-outline-variant px-gutter-md py-gutter-sm";
const CARD_CLASS = "flex min-w-0 items-center gap-gutter-sm";
const AVATAR_WRAP_CLASS =
  "relative shrink-0 rounded-full ring-1 ring-rd-outline-variant";
const PRESENCE_DOT_CLASS =
  "absolute right-[-1px] bottom-[-1px] h-[9px] w-[9px] rounded-full bg-emerald-500 ring-2 ring-rd-surface-lowest";
const SIGN_OUT_BUTTON_CLASS =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent p-0 text-rd-on-surface-variant transition-colors hover:bg-rd-error/10 hover:text-rd-error focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";

/** @handle when one exists, otherwise the e-mail, otherwise the manage-account label */
function accountLine(user: AccountIdentity | null, fallback: string): string {
  if (user?.username) return `@${user.username}`;
  return user?.email ?? fallback;
}

function totalSavedBytes(records: ReadonlyArray<{ byteSize: number }>): number {
  return records.reduce((sum, record) => sum + record.byteSize, 0);
}

export function SettingsUserFooter({ onClose }: SettingsUserFooterProps) {
  const { t } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const [asking, setAsking] = useState(false);
  const records = useSavedTracksStore((state) => state.records);
  const answerSignOut = useSavedTracksStore((state) => state.answerSignOut);

  const displayName = userDisplayName(user) ?? "Air";
  const handle = accountLine(user, t("settings.manage_account"));
  const signOutLabel = t("common.log_out");
  const downloadedBytes = totalSavedBytes(records);

  const signOut = async () => {
    onClose();
    await logout();
  };

  const requestSignOut = () => {
    if (shouldAskBeforeSignOut(useSavedTracksStore.getState())) {
      setAsking(true);
    } else {
      void signOut();
    }
  };

  return (
    <div className={FOOTER_CLASS}>
      <div className={CARD_CLASS}>
        <span className={AVATAR_WRAP_CLASS}>
          <UserAvatar user={user ?? null} size={AVATAR_SIZE} />
          <span aria-hidden className={PRESENCE_DOT_CLASS} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col font-rd-display">
          <span className="truncate text-rd-title-md text-rd-on-surface">
            {displayName}
          </span>
          <span className="truncate font-rd-mono text-rd-mono-sm text-rd-on-surface-variant">
            {handle}
          </span>
        </span>
        <button
          type="button"
          onClick={requestSignOut}
          title={signOutLabel}
          aria-label={signOutLabel}
          className={SIGN_OUT_BUTTON_CLASS}
        >
          <RdIcon name="logout" size={SIGN_OUT_ICON_SIZE} />
        </button>
      </div>
      <SignOutDialog
        open={asking}
        songCount={records.length}
        bytes={downloadedBytes}
        onCancel={() => setAsking(false)}
        onSignOut={(keep, remember) => {
          answerSignOut(keep, remember);
          setAsking(false);
          void signOut();
        }}
      />
    </div>
  );
}
