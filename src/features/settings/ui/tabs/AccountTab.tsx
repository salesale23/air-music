import { useState } from "react";
import { LockLine, MailLine } from "@mingcute/react";
import { useTranslation } from "@/languages";
import { useAuthStore } from "@/features/auth";
import { SettingRow, SettingSection } from "../controls";
import { AccountDeleteDialog } from "./AccountDeleteDialog";
import { AccountEmailDialog } from "./AccountEmailDialog";
import { AccountMiniProfile } from "./AccountMiniProfile";
import { AccountPasswordDialog } from "./AccountPasswordDialog";
import { PlainPill, Tile, TileRow } from "./AccountTiles";
import { formatDay } from "./accountFormat";

type OpenDialog = "email" | "password" | "delete" | null;

type Translate = (
  key: string,
  params?: Record<string, string | number>,
) => string;

const ICON_SIZE = 18;
const DELETE_LINK_CLASS =
  "cursor-pointer border-0 bg-transparent p-0 text-body font-[500] text-[#ff3b30] transition-opacity hover:opacity-80 dark:text-[#ff453a]";

/** hint for the password row: unset, last change date, or never changed */
function passwordHint(
  changedAt: string | null,
  hasPassword: boolean,
  locale: string,
  t: Translate,
): string {
  if (!hasPassword) return t("settings.account.password.not_set");
  if (changedAt) {
    return t("settings.account.password.changed", {
      date: formatDay(changedAt, locale),
    });
  }
  return t("settings.account.password.never_changed");
}

/** the e-mail line: the address itself, or a prompt to set a password first */
function emailHint(email: string, hasPassword: boolean, t: Translate): string {
  return hasPassword
    ? email
    : t("settings.account.email.needs_password", { email });
}

export function AccountTab({ searchQuery }: { searchQuery?: string }) {
  const { t, locale } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);
  const [dialog, setDialog] = useState<OpenDialog>(null);

  if (!user) {
    return (
      <SettingSection>
        <SettingRow
          title={t("settings.profile.sign_in")}
          description={t("settings.profile.not_signed_in")}
          searchQuery={searchQuery}
        />
      </SettingSection>
    );
  }

  // connections are managed by Supabase identities, so the account always has a password
  const hasPassword = true;
  const handle = user.username ? `@${user.username}` : user.email;
  const changeLabel = t("settings.account.change");

  return (
    <div className="flex flex-col gap-[22px]">
      {!searchQuery?.trim() ? <AccountMiniProfile /> : null}

      <div className="flex flex-col gap-[8px]">
        <SettingSection label={t("settings.account.sign_in_title")}>
          <TileRow
            tile={
              <Tile>
                <MailLine size={ICON_SIZE} />
              </Tile>
            }
            title={t("settings.account.email.title")}
            description={emailHint(user.email, hasPassword, t)}
            control={
              hasPassword ? (
                <PlainPill
                  label={changeLabel}
                  onClick={() => setDialog("email")}
                />
              ) : null
            }
          />
          <TileRow
            tile={
              <Tile>
                <LockLine size={ICON_SIZE} />
              </Tile>
            }
            title={t("settings.account.password.title")}
            description={passwordHint(
              user.passwordChangedAt,
              hasPassword,
              locale,
              t,
            )}
            control={
              <PlainPill
                label={
                  hasPassword ? changeLabel : t("settings.account.password.set")
                }
                onClick={() => setDialog("password")}
              />
            }
          />
        </SettingSection>
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setDialog("delete")}
          className={DELETE_LINK_CLASS}
        >
          {t("settings.account.delete.link")}
        </button>
      </div>

      <AccountEmailDialog
        open={dialog === "email"}
        currentEmail={user.email}
        onClose={() => setDialog(null)}
        onChanged={(next) => {
          setUser(next);
          setDialog(null);
        }}
      />
      <AccountPasswordDialog
        open={dialog === "password"}
        hasPassword={hasPassword}
        email={user.email}
        onClose={() => setDialog(null)}
        onChanged={() => {
          setUser({
            ...user,
            hasPassword: true,
            passwordChangedAt: new Date().toISOString(),
          });
          setDialog(null);
        }}
      />
      <AccountDeleteDialog
        open={dialog === "delete"}
        hasPassword={hasPassword}
        handle={handle}
        onClose={() => setDialog(null)}
        onDeleted={() => {
          setDialog(null);
          void logout();
        }}
      />
    </div>
  );
}
