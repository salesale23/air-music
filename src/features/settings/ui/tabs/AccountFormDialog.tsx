import type { FormEvent, ReactNode } from "react";
import { useTranslation } from "@/languages";
import { ApiError } from "@/shared/api";
import {
  DIALOG_BODY_CLASS,
  DIALOG_INTRO_CLASS,
  DIALOG_TITLE_CLASS,
  DialogActions,
  DialogButton,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";

const ERROR_KEYS: Record<string, string> = {
  WRONG_PASSWORD: "settings.account.errors.wrong_password",
  EMAIL_ALREADY_USED: "settings.account.errors.email_taken",
  INVALID_INPUT: "settings.account.errors.invalid_input",
  PASSWORD_CHECKS_LIMITED: "settings.account.errors.too_many_attempts",
  PASSWORD_REQUIRED: "settings.account.errors.password_required",
  CONFIRMATION_MISMATCH: "settings.account.errors.confirmation_mismatch",
};

export function accountErrorKey(error: unknown): string {
  if (error instanceof ApiError && error.code && ERROR_KEYS[error.code]) {
    return ERROR_KEYS[error.code]!;
  }
  if (error instanceof ApiError && error.status === 0) {
    return "settings.account.errors.offline";
  }
  return "settings.account.errors.unknown";
}

export function AccountField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-[6px]">
      <span className="text-caption font-[500] text-text-secondary">
        {label}
      </span>
      {children}
    </label>
  );
}

export function AccountFormDialog({
  open,
  title,
  description,
  submitLabel,
  busy,
  error,
  onClose,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onSubmit();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next || busy ? undefined : onClose())}
      maxWidth={400}
      zIndex={260}
    >
      <form className={DIALOG_BODY_CLASS} onSubmit={submit}>
        <h2 className={DIALOG_TITLE_CLASS}>
          {title}
        </h2>
        {description ? (
          <p className={DIALOG_INTRO_CLASS}>
            {description}
          </p>
        ) : null}
        <div className="mt-[18px] flex flex-col gap-[14px]">{children}</div>
        <p
          role="alert"
          className={
            error
              ? "m-0 pt-[12px] text-caption leading-[18px] text-[#ff3b30] dark:text-[#ff453a]"
              : "sr-only"
          }
        >
          {error}
        </p>
        <DialogActions className="mt-[18px] !flex-nowrap">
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
            variant="primary"
            loading={busy}
            className="!min-w-0 !flex-auto !px-[10px] dark:!bg-white dark:!text-black dark:hover:!bg-white/90"
          >
            {submitLabel}
          </DialogButton>
        </DialogActions>
      </form>
    </Dialog>
  );
}
