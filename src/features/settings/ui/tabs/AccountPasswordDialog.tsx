import { useState } from "react";
import { useTranslation } from "@/languages";
import { useAuthStore } from "@/features/auth";
import TextInput from "@/shared/ui/TextInput";
import {
  AccountField,
  AccountFormDialog,
  accountErrorKey,
} from "./AccountFormDialog";

const MIN_PASSWORD_LENGTH = 8;

type Translate = (key: string) => string;

interface PasswordCopy {
  title: string;
  description: string;
  submitLabel: string;
}

/** dialog wording switches between changing an existing password and setting a first one */
function passwordCopy(hasPassword: boolean, t: Translate): PasswordCopy {
  if (hasPassword) {
    return {
      title: t("settings.account.password.dialog_title"),
      description: t("settings.account.password.dialog_description"),
      submitLabel: t("settings.account.password.submit"),
    };
  }
  return {
    title: t("settings.account.password.set_title"),
    description: t("settings.account.password.set_description"),
    submitLabel: t("settings.account.password.set_submit"),
  };
}

/** checks the three fields in display order and names the first problem found */
function passwordProblem(
  hasPassword: boolean,
  current: string,
  next: string,
  repeat: string,
  t: Translate,
): string | null {
  if (hasPassword && !current) {
    return t("settings.account.errors.current_required");
  }
  if (next.length < MIN_PASSWORD_LENGTH) {
    return t("settings.account.errors.too_short");
  }
  if (next !== repeat) {
    return t("settings.account.errors.mismatch");
  }
  return null;
}

export function AccountPasswordDialog({
  open,
  hasPassword,
  onClose,
  onChanged,
}: {
  open: boolean;
  hasPassword: boolean;
  /** kept in the contract for callers; the dialog itself does not display it */
  email: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);

  // reopening always clears the three fields and any previous error
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setCurrent("");
      setNext("");
      setRepeat("");
      setError(null);
    }
  }

  const submit = async () => {
    const problem = passwordProblem(hasPassword, current, next, repeat, t);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await useAuthStore.getState().updatePassword(next);
      onChanged();
    } catch (err) {
      setError(t(accountErrorKey(err)));
    } finally {
      setBusy(false);
    }
  };

  /** typing into any field also dismisses a stale error message */
  const edit = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    if (error) setError(null);
  };

  const copy = passwordCopy(hasPassword, t);

  return (
    <AccountFormDialog
      open={open}
      title={copy.title}
      description={copy.description}
      submitLabel={copy.submitLabel}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      {hasPassword ? (
        <AccountField label={t("settings.account.password.current")}>
          <TextInput
            type="password"
            size="sm"
            autoFocus
            autoComplete="current-password"
            value={current}
            onChange={(event) => edit(setCurrent)(event.target.value)}
          />
        </AccountField>
      ) : null}
      <AccountField label={t("settings.account.password.new")}>
        <TextInput
          type="password"
          size="sm"
          autoFocus={!hasPassword}
          autoComplete="new-password"
          placeholder={t("settings.account.password.new_hint")}
          value={next}
          onChange={(event) => edit(setNext)(event.target.value)}
        />
      </AccountField>
      <AccountField label={t("settings.account.password.repeat")}>
        <TextInput
          type="password"
          size="sm"
          autoComplete="new-password"
          value={repeat}
          onChange={(event) => edit(setRepeat)(event.target.value)}
        />
      </AccountField>
    </AccountFormDialog>
  );
}
