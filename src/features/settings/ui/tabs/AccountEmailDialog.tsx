import { useState } from "react";
import { useTranslation } from "@/languages";
import { useAuthStore } from "@/features/auth";
import TextInput from "@/shared/ui/TextInput";
import type { AuthUser } from "@/shared/contracts";
import {
  AccountField,
  AccountFormDialog,
  accountErrorKey,
} from "./AccountFormDialog";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Translate = (key: string) => string;

/** the signed-in user straight from the store, for merging the new address into */
function signedInUser(): AuthUser {
  return useAuthStore.getState().user as AuthUser;
}

/** rejects malformed addresses and the address that is already on file */
function emailProblem(
  address: string,
  currentEmail: string,
  t: Translate,
): string | null {
  if (!EMAIL_PATTERN.test(address)) {
    return t("settings.account.errors.invalid_email");
  }
  if (address.toLowerCase() === currentEmail.toLowerCase()) {
    return t("settings.account.errors.same_email");
  }
  return null;
}

export function AccountEmailDialog({
  open,
  currentEmail,
  onClose,
  onChanged,
}: {
  open: boolean;
  currentEmail: string;
  onClose: () => void;
  onChanged: (user: AuthUser) => void;
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);

  // every fresh opening starts from an empty field and no leftover error
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setEmail("");
      setError(null);
    }
  }

  const submit = async () => {
    const trimmed = email.trim();
    const problem = emailProblem(trimmed, currentEmail, t);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    try {
      await useAuthStore.getState().updateEmail(trimmed);
      onChanged({ ...signedInUser(), email: trimmed });
    } catch (err) {
      setError(t(accountErrorKey(err)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AccountFormDialog
      open={open}
      title={t("settings.account.email.dialog_title")}
      description={t("settings.account.email.dialog_description", {
        email: currentEmail,
      })}
      submitLabel={t("settings.account.email.submit")}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <AccountField label={t("settings.account.email.new")}>
        <TextInput
          type="email"
          size="sm"
          autoFocus
          autoComplete="email"
          placeholder={t("common.email_placeholder")}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (error) setError(null);
          }}
        />
      </AccountField>
    </AccountFormDialog>
  );
}
