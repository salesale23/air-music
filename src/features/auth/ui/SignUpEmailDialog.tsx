import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "@/languages";
import {
  DIALOG_BODY_CLASS,
  DIALOG_BUTTON_CLASS,
  DIALOG_ERROR_CLASS,
  DIALOG_INTRO_CLASS,
  DIALOG_PRIMARY_BUTTON_CLASS,
  DIALOG_TITLE_CLASS,
  DialogActions,
  DialogButton,
  INTERACTIVE_TEXT_CLASS,
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import TextInput from "@/shared/ui/TextInput";
import { PROVIDER_NAMES, type PendingSignUp } from "../hooks/useProviderSignIn";
import { authErrorKey } from "../lib/authErrorKey";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const ERROR_KEYS: Record<string, string> = {
  INVALID_INPUT: "login.sign_up_email.errors.invalid",
  NETWORK_ACCOUNT_LIMIT: "login.sign_up_email.errors.network_limit",
  ATTEMPT_NOT_FOUND: "login.link.errors.expired",
  PROVIDER_ACCOUNT_TAKEN: "login.link.errors.taken",
  EMAIL_ALREADY_USED: "login.email_auth.errors.email_already_used",
  INVALID_CODE: "login.email_auth.errors.invalid_code",
  VERIFICATION_FAILED: "login.email_auth.errors.verification_failed",
  CODE_EXPIRED: "login.email_auth.errors.code_expired",
  WEAK_PASSWORD: "login.email_auth.errors.weak_password",
};

const FIELD_BOX = "mt-[18px] flex flex-col gap-[6px]";
const CONFIRM_BOX = "mt-[12px] flex flex-col gap-[6px]";
const FIELD_LABEL = "text-caption font-[500] text-text-secondary";
const SENT_NOTE = "m-0 mt-[10px] text-[13px] leading-[1.45] text-text-tertiary";
const ACTIONS_CLASS = "mt-[6px] !flex-nowrap";
const RESEND_CLASS = `mt-[10px] cursor-pointer border-0 bg-transparent p-0 text-left text-caption font-[500] ${INTERACTIVE_TEXT_CLASS} hover:underline underline-offset-2 disabled:opacity-50`;

export type EmailAuthDialogMode = "signup" | "reset";

type DialogStep = "email" | "code" | "password" | "done";

type EmailDialogProps = {
  signUp?: PendingSignUp | null;
  onSubmit?: (email: string) => Promise<void>;
  onClose: () => void;
  mode?: "provider" | EmailAuthDialogMode;
  email?: string;
  onVerify?: (code: string) => Promise<void>;
  onResend?: () => Promise<void>;
  onUpdatePassword?: (password: string) => Promise<void>;
  onDone?: () => void;
};

/** Labelled field wrapper shared by every input in the dialog. */
function Field({
  label,
  box = FIELD_BOX,
  children,
}: {
  label: string;
  box?: string;
  children: ReactNode;
}) {
  return (
    <label className={box}>
      <span className={FIELD_LABEL}>{label}</span>
      {children}
    </label>
  );
}

export function SignUpEmailDialog({
  signUp,
  onSubmit,
  onClose,
  mode = "provider",
  email: emailProp,
  onVerify,
  onResend,
  onUpdatePassword,
  onDone,
}: EmailDialogProps) {
  const { t } = useTranslation();
  const isProvider = mode === "provider";
  const isReset = mode === "reset";
  const [email, setEmail] = useState(emailProp ?? signUp?.emailHint ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<DialogStep>(isProvider ? "email" : "code");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const provider = signUp ? PROVIDER_NAMES[signUp.provider] : "";

  const begin = () => {
    setBusy(true);
    setError(null);
  };

  const fail = (err: unknown) => {
    setError(t(authErrorKey(err, ERROR_KEYS), { provider }));
    setBusy(false);
  };

  /** State setter that also clears a visible error while the user types. */
  const typing = (apply: (value: string) => void) => (value: string) => {
    apply(value);
    if (error) setError(null);
  };
  const editEmail = typing(setEmail);
  const editCode = typing(setCode);
  const editPassword = typing(setPassword);
  const editConfirm = typing(setConfirmPassword);

  const submitEmail = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setError(t("login.sign_up_email.errors.invalid"));
      return;
    }
    begin();
    try {
      if (onSubmit) await onSubmit(trimmed);
      if (!isProvider) setStep("code");
    } catch (err) {
      fail(err);
    }
  };

  const submitCode = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = code.trim();
    if (!trimmed) {
      setError(t("login.email_auth.errors.invalid_code"));
      return;
    }
    begin();
    try {
      if (onVerify) await onVerify(trimmed);
      if (isReset) {
        setStep("password");
        setBusy(false);
      }
    } catch (err) {
      fail(err);
    }
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      setError(t("login.errors.password_min_8"));
      return;
    }
    if (password !== confirmPassword) {
      setError(t("login.errors.password_mismatch"));
      return;
    }
    begin();
    try {
      if (onUpdatePassword) await onUpdatePassword(password);
      setStep("done");
      setBusy(false);
    } catch (err) {
      fail(err);
    }
  };

  const resend = async () => {
    if (busy || !onResend) return;
    begin();
    try {
      await onResend();
    } catch (err) {
      fail(err);
    }
    setBusy(false);
  };

  const submitters: Record<
    DialogStep,
    ((event: FormEvent) => Promise<void>) | undefined
  > = {
    email: submitEmail,
    code: submitCode,
    password: submitPassword,
    done: undefined,
  };

  const title = isProvider
    ? t("login.sign_up_email.title")
    : isReset
      ? t("login.email_auth.reset_title")
      : t("login.email_auth.title");

  const intro =
    step === "done"
      ? t("login.email_auth.password_updated")
      : step === "email" && isProvider
        ? t("login.sign_up_email.description", { provider })
        : step === "password"
          ? t("login.email_auth.reset_description")
          : t("login.email_auth.description");

  const submitText =
    step === "email"
      ? isProvider
        ? t("login.sign_up_email.submit")
        : t("login.email_auth.verify")
      : step === "code"
        ? t("login.email_auth.verify")
        : t("login.email_auth.update_password");

  return (
    <Dialog
      open
      onOpenChange={(next) => (next || busy ? undefined : onClose())}
      maxWidth={420}
      zIndex={260}
    >
      <form
        className={DIALOG_BODY_CLASS}
        onSubmit={(event) => void submitters[step]?.(event)}
      >
        <h2 className={DIALOG_TITLE_CLASS}>{title}</h2>
        <p className={DIALOG_INTRO_CLASS}>{intro}</p>
        {step === "email" ? (
          <Field label={t("login.sign_up_email.label")}>
            <TextInput
              type="email"
              size="sm"
              autoFocus
              autoComplete="email"
              placeholder={t("common.email_placeholder")}
              value={email}
              onChange={(event) => editEmail(event.target.value)}
            />
          </Field>
        ) : step === "code" ? (
          <>
            <p className={SENT_NOTE}>
              {t("login.email_auth.sent_to")} {email.trim()}
            </p>
            <Field label={t("login.email_auth.code_label")}>
              <TextInput
                type="text"
                size="sm"
                autoFocus
                autoComplete="one-time-code"
                inputMode="numeric"
                placeholder={t("login.email_auth.code_placeholder")}
                value={code}
                onChange={(event) => editCode(event.target.value)}
              />
            </Field>
            {onResend ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void resend()}
                className={RESEND_CLASS}
              >
                {t("login.email_auth.resend")}
              </button>
            ) : null}
          </>
        ) : step === "password" ? (
          <>
            <Field label={t("login.email_auth.new_password_label")}>
              <TextInput
                type="password"
                size="sm"
                autoFocus
                autoComplete="new-password"
                value={password}
                onChange={(event) => editPassword(event.target.value)}
              />
            </Field>
            <Field
              box={CONFIRM_BOX}
              label={t("login.email_auth.confirm_password_label")}
            >
              <TextInput
                type="password"
                size="sm"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => editConfirm(event.target.value)}
              />
            </Field>
          </>
        ) : null}
        <p role="alert" className={DIALOG_ERROR_CLASS}>
          {error}
        </p>
        {step === "done" ? (
          <DialogActions className={ACTIONS_CLASS}>
            <DialogButton
              type="button"
              variant="primary"
              className={DIALOG_PRIMARY_BUTTON_CLASS}
              disabled={busy}
              onClick={() => {
                onClose();
                onDone?.();
              }}
            >
              {t("login.email_auth.continue_sign_in")}
            </DialogButton>
          </DialogActions>
        ) : (
          <DialogActions className={ACTIONS_CLASS}>
            <DialogButton
              type="button"
              className={DIALOG_BUTTON_CLASS}
              disabled={busy}
              onClick={onClose}
            >
              {t("common.cancel")}
            </DialogButton>
            <DialogButton
              type="submit"
              variant="primary"
              loading={busy}
              className={DIALOG_PRIMARY_BUTTON_CLASS}
            >
              {submitText}
            </DialogButton>
          </DialogActions>
        )}
      </form>
    </Dialog>
  );
}
