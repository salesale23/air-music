import { useState, type FormEvent } from "react";
import { useTranslation } from "@/languages";
import { useAuthStore } from "@/features/auth";
import {
  DIALOG_BODY_CLASS,
  DIALOG_INTRO_CLASS,
  DIALOG_TITLE_CLASS,
  DialogActions,
  DialogButton,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import TextInput from "@/shared/ui/TextInput";
import { AccountField, accountErrorKey } from "./AccountFormDialog";

export function AccountDeleteDialog({
  open,
  hasPassword,
  handle,
  onClose,
  onDeleted,
}: {
  open: boolean;
  hasPassword: boolean;
  handle: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setValue("");
      setError(null);
    }
  }

  void hasPassword;
  const ready =
    value.trim().replace(/^@/, "").toLowerCase() ===
    handle.replace(/^@/, "").toLowerCase();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    try {
      await useAuthStore.getState().deleteAccount();
      onDeleted();
    } catch (err) {
      setError(t(accountErrorKey(err)));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next || busy ? undefined : onClose())}
      maxWidth={420}
      zIndex={260}
    >
      <form
        className={DIALOG_BODY_CLASS}
        role="alertdialog"
        onSubmit={(event) => void submit(event)}
      >
        <h2 className={DIALOG_TITLE_CLASS}>
          {t("settings.account.delete.dialog_title")}
        </h2>
        <p className={DIALOG_INTRO_CLASS}>
          {t("settings.account.delete.dialog_description")}
        </p>
        <div className="mt-[18px]">
          <AccountField
            label={
              t("settings.account.delete.type_handle", { handle })
            }
          >
            <TextInput
              type="text"
              autoFocus
              autoComplete="off"
              hasError={Boolean(error)}
              className="border-transparent"
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                if (error) setError(null);
              }}
            />
          </AccountField>
        </div>
        {error ? (
          <p
            role="alert"
            className="m-0 pt-[8px] text-caption leading-[18px] text-[#ff3b30] dark:text-[#ff453a]"
          >
            {error}
          </p>
        ) : null}
        <DialogActions className="mt-[16px] !flex-nowrap">
          <DialogButton
            type="button"
            className="!min-w-0 !flex-auto !px-[10px]"
            onClick={onClose}
            disabled={busy}
          >
            {t("common.cancel")}
          </DialogButton>
          <DialogButton
            type="submit"
            variant="danger"
            loading={busy}
            disabled={!ready}
            className="!min-w-0 !flex-auto !px-[10px]"
          >
            {t("settings.account.delete.submit")}
          </DialogButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
