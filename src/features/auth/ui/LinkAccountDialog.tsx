import { useState, type FormEvent } from "react";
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
} from "@/shared/ui";
import Dialog from "@/shared/ui/Dialog";
import TextInput from "@/shared/ui/TextInput";
import { PROVIDER_NAMES, type PendingLink } from "../hooks/useProviderSignIn";
import { authErrorKey } from "../lib/authErrorKey";

const ERROR_KEYS: Record<string, string> = {
  WRONG_PASSWORD: "login.link.errors.wrong_password",
  PASSWORD_CHECKS_LIMITED: "login.link.errors.too_many_attempts",
  ATTEMPT_NOT_FOUND: "login.link.errors.expired",
  PROVIDER_ACCOUNT_TAKEN: "login.link.errors.taken",
  ACCOUNT_BLOCKED: "login.link.errors.blocked",
};

type Step = "password" | "takeover";

export function LinkAccountDialog({
  link,
  onConnect,
  onClose,
}: {
  link: PendingLink;
  onConnect: (
    proof: { password: string } | { takeOver: true },
  ) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>(
    link.hasPassword ? "password" : "takeover",
  );
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const provider = PROVIDER_NAMES[link.provider];
  const stuck = !link.hasPassword && !link.canTakeOver;

  const run = async (proof: { password: string } | { takeOver: true }) => {
    setBusy(true);
    setError(null);
    try {
      await onConnect(proof);
    } catch (err) {
      setError(t(authErrorKey(err, ERROR_KEYS), { provider }));
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (step === "takeover") {
      void run({ takeOver: true });
      return;
    }
    if (!password) {
      setError(t("login.link.errors.password_required"));
      return;
    }
    void run({ password });
  };

  const title =
    step === "takeover"
      ? t("login.link.takeover_title")
      : t("login.link.title");

  const description = stuck
    ? t("login.link.other_method", { email: link.email, provider })
    : step === "takeover"
      ? t("login.link.takeover_description", { email: link.email, provider })
      : t("login.link.description", { email: link.email, provider });

  return (
    <Dialog
      open
      onOpenChange={(next) => (next || busy ? undefined : onClose())}
      maxWidth={420}
      zIndex={260}
    >
      <form
        className={DIALOG_BODY_CLASS}
        onSubmit={submit}
        role={step === "takeover" ? "alertdialog" : undefined}
      >
        <h2 className={DIALOG_TITLE_CLASS}>
          {title}
        </h2>
        <p className={DIALOG_INTRO_CLASS}>
          {description}
        </p>

        {step === "password" && !stuck ? (
          <label className="mt-[18px] flex flex-col gap-[6px]">
            <span className="text-caption font-[500] text-text-secondary">
              {t("login.link.password_label")}
            </span>
            <TextInput
              type="password"
              size="sm"
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                if (error) setError(null);
              }}
            />
          </label>
        ) : null}

        <p
          role="alert"
          className={DIALOG_ERROR_CLASS}
        >
          {error}
        </p>

        <DialogActions className="mt-[6px] !flex-nowrap">
          <DialogButton
            type="button"
            className={DIALOG_BUTTON_CLASS}
            disabled={busy}
            onClick={() =>
              step === "takeover" && link.hasPassword
                ? (setStep("password"), setError(null))
                : onClose()
            }
          >
            {step === "takeover" && link.hasPassword
              ? t("login.btn_back")
              : t("common.cancel")}
          </DialogButton>
          {stuck ? null : (
            <DialogButton
              type="submit"
              variant={step === "takeover" ? "danger" : "primary"}
              loading={busy}
              className={
                step === "takeover"
                  ? DIALOG_BUTTON_CLASS
                  : DIALOG_PRIMARY_BUTTON_CLASS
              }
            >
              {step === "takeover"
                ? t("login.link.takeover_submit")
                : t("login.link.submit", { provider })}
            </DialogButton>
          )}
        </DialogActions>

        {step === "password" && !stuck ? (
          <p className="m-0 mt-[14px] text-center text-caption leading-[1.45] text-text-tertiary">
            {link.canTakeOver ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setStep("takeover");
                  setError(null);
                }}
                className="cursor-pointer border-0 bg-transparent p-0 text-caption font-[500] text-text-secondary underline underline-offset-2 hover:text-text-primary"
              >
                {t("login.link.takeover_offer", { provider })}
              </button>
            ) : (
              t("login.link.forgot_hint", { provider })
            )}
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
