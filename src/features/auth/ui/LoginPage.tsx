import { useEffect as useEff, useState as useS } from "react";
import { useNavigate as useRouteNavigate } from "react-router-dom";
import { AnimatePresence as Presence, motion as M } from "framer-motion";
import {
  DIALOG_INTRO_CLASS as INTRO_TEXT,
  dismissToast as closeToast,
  showToast as notify,
} from "@/shared/ui";
import Btn from "@/shared/ui/Button";
import FieldInput from "@/shared/ui/TextInput";
import {
  EyeLine as IconEye,
  EyeCloseLine as IconEyeOff,
  ArrowLeftLine as IconArrowLeft,
  MailSendLine as IconMailSent,
} from "@mingcute/react";
import WindowBar from "@/features/navigation/ui/WindowControls";
import BrandSide from "./LoginBrandPanel";
import { ProviderSignInButtons as SocialButtons } from "./ProviderSignInButtons";
import { useWindowState as useWinState } from "@/features/navigation/hooks/useWindowState";
import {
  authErrorMessage as authErrorText,
  getAuthErrorCode as authErrorCode,
  useAuthStore as useAuth,
} from "../store/authStore";
import { useTranslation as useTr } from "@/languages";
import { cn as mergeClasses } from "@/shared/lib";
import { EMAIL_RE as EMAIL_PATTERN } from "../lib/passwordReset";
import { SignUpEmailDialog as VerifyEmailDialog } from "./SignUpEmailDialog";
import { ApiError as RequestError } from "@/shared/api";
import {
  useUsernameAvailability as useHandleAvailability,
  type UsernameStatus as HandleStatus,
} from "../hooks/useUsernameAvailability";

const HANDLE_PATTERN = /^[a-z0-9_]{3,30}$/;

const SLIDE_TIMING = {
  duration: 0.18,
  ease: [0.22, 1, 0.36, 1],
} as const;

/** Shared enter/exit animation for every collapsible form section. */
const SLIDE_MOTION = {
  initial: { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1 },
  exit: { height: 0, opacity: 0 },
  transition: SLIDE_TIMING,
} as const;

/** Error codes the form words itself; any other code falls back to the auth store's message. */
const ERROR_KEY_BY_CODE: Record<string, string> = {
  server_unavailable: "login.errors.server_unavailable",
  server_error: "login.errors.server_error",
  invalid_credentials: "login.errors.invalid_credentials",
  email_already_used: "login.errors.email_already_used",
  username_reserved: "login.errors.username_reserved",
  username_taken: "login.errors.username_taken",
  invalid_username: "login.errors.username_invalid",
  invalid_input: "login.errors.display_name_required",
  human_check_cancelled: "login.errors.human_check_cancelled",
  human_check_failed: "login.errors.human_check_failed",
  rate_limited: "common.error_too_many",
  email_not_confirmed: "login.email_auth.errors.email_unconfirmed",
  invalid_code: "login.email_auth.errors.invalid_code",
  verification_failed: "login.email_auth.errors.verification_failed",
  code_expired: "login.email_auth.errors.code_expired",
  weak_password: "login.email_auth.errors.weak_password",
  email_address_invalid: "login.errors.email_address_invalid",
  captcha_failed: "login.errors.captcha_failed",
  signup_disabled: "login.errors.signup_disabled",
};

/** Toasts superseded by a fresh auth error. */
const OLD_TOAST_IDS = [
  "network-timeout-toast",
  "network-error-toast",
  "server-error-500",
  "server-error-502",
  "server-error-503",
];

const EYE_BTN =
  "flex h-7 w-7 items-center justify-center rounded-item text-text-tertiary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-text-secondary cursor-pointer";
const EYE_GLYPH = "h-4 w-4";
const BACK_BTN = "w-[110px] shrink-0";
const BACK_TEXT = "relative -left-[1.5px] top-[1px]";
const SPINNER =
  "h-[14px] w-[14px] animate-spin rounded-full border-2 border-current border-t-transparent";
const FRAME_BASE =
  "relative flex h-full w-full overflow-hidden bg-bg-canvas dark:bg-[#050506]";
const FRAME_EDGE = "rounded-none border-0";
const FRAME_WINDOWED =
  "rounded-item border border-black/[0.06] dark:border-white/[0.06]";
const LAYOUT_GRID =
  "relative z-10 grid h-full w-full grid-cols-1 md:grid-cols-[1.05fr_1fr]";
const SCROLL_COL =
  "flex h-full w-full flex-col justify-between overflow-y-auto px-[28px] py-[28px]";
const FORM_COL = "mx-auto my-auto flex w-full max-w-[360px] flex-col py-4";
const HEADING_BLOCK = "mb-[20px]";
const HEADING =
  "m-0 text-[24px] font-[650] leading-[1.15] tracking-[-0.03em] text-text-primary";
const FORM_BODY = "w-full";
const FORM_ROW = "flex flex-col";
const STEP_BOX = "overflow-hidden flex flex-col";
const PLAIN_BOX = "overflow-hidden";
const RESET_CARD =
  "flex items-start gap-[12px] rounded-item bg-fill px-[14px] py-[12px]";
const RESET_ICON = "mt-[1px] shrink-0 text-text-primary";
const RESET_BODY = "flex min-w-0 flex-col gap-[3px]";
const RESET_TITLE = "text-body font-[600] text-text-primary";
const RESET_EMAIL = "truncate text-body text-text-secondary";
const RESET_HINT = "text-caption leading-[1.4] text-text-tertiary";
const EMAIL_LABEL = "mb-[7px] text-caption font-[500] text-text-secondary";
const INPUT_SKIN = "border-0 bg-fill dark:bg-white/[0.05]";
const PASSWORD_ROW = "mb-[7px] mt-[15px] flex items-center justify-between";
const FIELD_CAPTION = "text-caption font-[500] text-text-secondary";
const FORGOT_LINK =
  "cursor-pointer rounded-xs border-none bg-transparent p-0 text-caption font-[500] text-text-tertiary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-text-primary";
const CONFIRM_LABEL =
  "mb-[7px] mt-[15px] block text-caption font-[500] text-text-secondary";
const FIRST_LABEL =
  "mb-[7px] block text-caption font-[500] text-text-secondary";
const AT_SIGN = "text-label font-medium text-text-tertiary select-none";
const FIELD_ERROR = "mt-1 text-[11px] font-[500] text-accent-primary";
const FIELD_HINT_TEXT = "mt-1 text-[11px] text-text-tertiary";
const SECOND_LABEL =
  "mb-[7px] mt-[14px] block text-caption font-[500] text-text-secondary";
const ACTION_GAP = "h-[14px]";
const FULL_BTN = "mt-[2px] w-full";
const BUTTON_ROW = "mt-[2px] flex items-center gap-[10px]";
const FLEX_BTN = "flex-1";
const SWITCH_PROMPT =
  "mt-[12px] mb-0 text-center text-caption text-text-tertiary";
const SWITCH_LINK =
  "cursor-pointer border-0 bg-transparent p-0 text-caption font-[500] text-text-secondary transition-colors hover:text-text-primary hover:underline underline-offset-2";
const LEGAL_TEXT =
  "m-0 shrink-0 text-center text-[11px] leading-[1.5] text-text-tertiary";
const LEGAL_LINK =
  "text-text-secondary underline underline-offset-2 hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-text-primary rounded-xs transition-colors";

/** Recognises the api's duplicate-email refusal during registration. */
function isEmailTaken(err: unknown): boolean {
  return err instanceof RequestError && err.code === "EMAIL_ALREADY_USED";
}

type FormMode = "login" | "register" | "forgot";
type SignupStep = 1 | 2;
type FieldName = "username" | "displayName";
type OtpFlow = "signup" | "reset";

function errorKeyOf(code: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(ERROR_KEY_BY_CODE, code)
    ? ERROR_KEY_BY_CODE[code]
    : undefined;
}

/** Eye button in a password field's right slot. */
function EyeToggle({
  visible,
  label,
  onToggle,
}: {
  visible: boolean;
  label: string;
  onToggle: () => void;
}) {
  const Glyph = visible ? IconEyeOff : IconEye;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onToggle}
      className={EYE_BTN}
    >
      <Glyph className={EYE_GLYPH} />
    </button>
  );
}

/** Outline back button with the arrow nudged left, for the reset and register footers. */
function GoBackButton({
  disabled,
  onClick,
  label,
}: {
  disabled: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <Btn
      type="button"
      variant="outline"
      disabled={disabled}
      onClick={onClick}
      className={BACK_BTN}
    >
      <IconArrowLeft className={EYE_GLYPH} />
      <span className={BACK_TEXT}>{label}</span>
    </Btn>
  );
}

/** Wording of a submit button: busy text with a spinner while the form is sending. */
function buttonContent(busy: boolean, busyText: string, idleText: string) {
  if (!busy) return idleText;
  return (
    <>
      <span className={SPINNER} />
      <span>{busyText}</span>
    </>
  );
}

function ResetNoticeCard({ email }: { email: string }) {
  const { t: tr } = useTr();
  return (
    <div className={RESET_CARD}>
      <IconMailSent size={20} className={RESET_ICON} />
      <div className={RESET_BODY}>
        <span className={RESET_TITLE}>{tr("login.reset_sent_card_title")}</span>
        <span className={RESET_EMAIL}>{email.trim()}</span>
        <span className={RESET_HINT}>{tr("login.reset_sent_card_hint")}</span>
      </div>
    </div>
  );
}

function EmailInput({
  mode,
  email,
  locked,
  disabled,
  invalid,
  onEmailChange,
}: {
  mode: FormMode;
  email: string;
  locked: boolean;
  disabled: boolean;
  invalid: boolean;
  onEmailChange: (value: string) => void;
}) {
  const { t: tr } = useTr();
  const loginMode = mode === "login";
  return (
    <>
      <label className={EMAIL_LABEL} htmlFor="auth-email">
        {loginMode
          ? tr("login.label_email_or_username")
          : tr("login.label_email")}
      </label>
      <FieldInput
        id="auth-email"
        autoFocus
        type={loginMode ? "text" : "email"}
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        autoComplete="email"
        placeholder={
          loginMode
            ? tr("login.placeholder_email_or_username")
            : tr("login.placeholder_email")
        }
        value={email}
        hasError={invalid}
        aria-invalid={invalid}
        aria-describedby={invalid ? "auth-form-error" : undefined}
        onChange={(ev) => onEmailChange(ev.target.value)}
        className={INPUT_SKIN}
        disabled={disabled || locked}
      />
    </>
  );
}

function PasswordInput({
  mode,
  password,
  visible,
  disabled,
  invalid,
  onPasswordChange,
  onToggleVisible,
  onForgot,
}: {
  mode: FormMode;
  password: string;
  visible: boolean;
  disabled: boolean;
  invalid: boolean;
  onPasswordChange: (value: string) => void;
  onToggleVisible: () => void;
  onForgot: () => void;
}) {
  const { t: tr } = useTr();
  const loginMode = mode === "login";
  return (
    <>
      <div className={PASSWORD_ROW}>
        <label className={FIELD_CAPTION} htmlFor="auth-password">
          {tr("login.label_password")}
        </label>
        {loginMode && (
          <button
            type="button"
            onClick={onForgot}
            disabled={disabled}
            className={FORGOT_LINK}
          >
            {tr("login.forgot_password")}
          </button>
        )}
      </div>
      <FieldInput
        id="auth-password"
        type={visible ? "text" : "password"}
        autoComplete={loginMode ? "current-password" : "new-password"}
        placeholder={
          loginMode
            ? tr("login.placeholder_password")
            : tr("login.placeholder_password_new")
        }
        value={password}
        hasError={invalid}
        aria-invalid={invalid}
        aria-describedby={invalid ? "auth-form-error" : undefined}
        onChange={(ev) => onPasswordChange(ev.target.value)}
        className={INPUT_SKIN}
        disabled={disabled}
        rightSlot={
          <EyeToggle
            visible={visible}
            label={
              visible ? tr("login.hide_password") : tr("login.show_password")
            }
            onToggle={onToggleVisible}
          />
        }
      />
    </>
  );
}

function ConfirmInput({
  value,
  visible,
  disabled,
  invalid,
  onChange,
  onToggleVisible,
}: {
  value: string;
  visible: boolean;
  disabled: boolean;
  invalid: boolean;
  onChange: (value: string) => void;
  onToggleVisible: () => void;
}) {
  const { t: tr } = useTr();
  return (
    <>
      <label className={CONFIRM_LABEL} htmlFor="auth-confirm">
        {tr("login.label_confirm_password")}
      </label>
      <FieldInput
        id="auth-confirm"
        type={visible ? "text" : "password"}
        autoComplete="new-password"
        placeholder={tr("login.placeholder_confirm")}
        value={value}
        hasError={invalid}
        aria-invalid={invalid}
        aria-describedby={invalid ? "auth-form-error" : undefined}
        onChange={(ev) => onChange(ev.target.value)}
        className={INPUT_SKIN}
        disabled={disabled}
        rightSlot={
          <EyeToggle
            visible={visible}
            label={
              visible ? tr("login.hide_password") : tr("login.show_password")
            }
            onToggle={onToggleVisible}
          />
        }
      />
    </>
  );
}

function HandleInputs({
  username,
  displayName,
  status,
  taken,
  error,
  errorField,
  disabled,
  onUsernameChange,
  onDisplayNameChange,
}: {
  username: string;
  displayName: string;
  status: HandleStatus;
  taken: boolean;
  error: string;
  errorField: FieldName | null;
  disabled: boolean;
  onUsernameChange: (value: string) => void;
  onDisplayNameChange: (value: string) => void;
}) {
  const { t: tr } = useTr();
  const usernameFlagged = Boolean(error) && errorField !== "displayName";
  const usernameInvalid = taken || usernameFlagged;
  const describedBy =
    (error && errorField !== "displayName") || taken
      ? "auth-form-error"
      : "auth-username-hint";
  const showUsernameError = (error && errorField === "username") || taken;
  const displayNameInvalid = Boolean(error) && errorField !== "username";
  const statusHint =
    status === "checking"
      ? tr("login.username_checking")
      : status === "available"
        ? tr("login.username_available")
        : tr("login.username_hint");

  return (
    <>
      <label className={FIRST_LABEL} htmlFor="auth-username">
        {tr("login.label_username")}
      </label>
      <FieldInput
        id="auth-username"
        autoFocus
        type="text"
        autoCapitalize="none"
        spellCheck={false}
        autoComplete="username"
        placeholder={tr("login.placeholder_username")}
        value={username}
        icon={<span className={AT_SIGN}>@</span>}
        hasError={usernameInvalid}
        aria-invalid={usernameInvalid}
        aria-describedby={describedBy}
        onChange={(ev) => onUsernameChange(ev.target.value)}
        className={INPUT_SKIN}
        disabled={disabled}
      />
      {showUsernameError ? (
        <span id="auth-form-error" role="alert" className={FIELD_ERROR}>
          {error && errorField === "username"
            ? error
            : tr("login.errors.username_taken")}
        </span>
      ) : (
        <span
          id="auth-username-hint"
          aria-live="polite"
          className={FIELD_HINT_TEXT}
        >
          {statusHint}
        </span>
      )}
      <label className={SECOND_LABEL} htmlFor="auth-display-name">
        {tr("login.label_display_name")}
      </label>
      <FieldInput
        id="auth-display-name"
        type="text"
        autoComplete="name"
        placeholder={tr("login.placeholder_display_name")}
        // the api refuses a longer display name (400)
        maxLength={64}
        value={displayName}
        hasError={displayNameInvalid}
        aria-invalid={displayNameInvalid}
        aria-describedby={error ? "auth-form-error" : undefined}
        onChange={(ev) => onDisplayNameChange(ev.target.value)}
        className={INPUT_SKIN}
        disabled={disabled}
      />
    </>
  );
}

function FooterActions({
  mode,
  resetSent,
  registerStep,
  submitting,
  usernameTaken,
  onSelectMode,
  onRegisterBack,
}: {
  mode: FormMode;
  resetSent: boolean;
  registerStep: SignupStep;
  submitting: boolean;
  usernameTaken: boolean;
  onSelectMode: (next: FormMode) => void;
  onRegisterBack: () => void;
}) {
  const { t: tr } = useTr();
  return (
    <Presence initial={false}>
      {mode === "forgot" ? (
        resetSent ? (
          <M.div
            key="reset-sent-footer"
            {...SLIDE_MOTION}
            className={PLAIN_BOX}
          >
            <Btn
              type="button"
              onClick={() => onSelectMode("login")}
              className={FULL_BTN}
            >
              {tr("login.btn_back_to_sign_in")}
            </Btn>
          </M.div>
        ) : (
          <M.div key="reset-footer" {...SLIDE_MOTION} className={PLAIN_BOX}>
            <div className={BUTTON_ROW}>
              <GoBackButton
                disabled={submitting}
                onClick={() => onSelectMode("login")}
                label={tr("login.btn_back")}
              />
              <Btn type="submit" disabled={submitting} className={FLEX_BTN}>
                {buttonContent(
                  submitting,
                  tr("login.btn_sending_link"),
                  tr("login.btn_send_link"),
                )}
              </Btn>
            </div>
          </M.div>
        )
      ) : mode === "login" ? (
        <M.div key="login-footer" {...SLIDE_MOTION} className={PLAIN_BOX}>
          <Btn type="submit" disabled={submitting} className={FULL_BTN}>
            {buttonContent(
              submitting,
              tr("login.btn_signing_in"),
              tr("login.btn_sign_in"),
            )}
          </Btn>
        </M.div>
      ) : registerStep === 1 ? (
        <M.div
          key="register-step1-footer"
          {...SLIDE_MOTION}
          className={PLAIN_BOX}
        >
          <Btn type="submit" disabled={submitting} className={FULL_BTN}>
            {tr("login.btn_continue")}
          </Btn>
        </M.div>
      ) : (
        <M.div
          key="register-step2-footer"
          {...SLIDE_MOTION}
          className={PLAIN_BOX}
        >
          <div className={BUTTON_ROW}>
            <GoBackButton
              disabled={submitting}
              onClick={onRegisterBack}
              label={tr("login.btn_back")}
            />
            <Btn
              type="submit"
              disabled={submitting || usernameTaken}
              className={FLEX_BTN}
            >
              {buttonContent(
                submitting,
                tr("login.btn_creating_account"),
                tr("login.btn_create_account"),
              )}
            </Btn>
          </div>
        </M.div>
      )}
    </Presence>
  );
}

function SwitchPrompt({
  mode,
  disabled,
  onSelectMode,
}: {
  mode: FormMode;
  disabled: boolean;
  onSelectMode: (next: FormMode) => void;
}) {
  const { t: tr } = useTr();
  if (mode === "login") {
    return (
      <p className={SWITCH_PROMPT}>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSelectMode("register")}
          className={SWITCH_LINK}
        >
          {tr("login.btn_create_account")}
        </button>
      </p>
    );
  }
  if (mode === "register") {
    return (
      <p className={SWITCH_PROMPT}>
        {tr("login.have_account") + " "}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onSelectMode("login")}
          className={SWITCH_LINK}
        >
          {tr("login.have_account_action")}
        </button>
      </p>
    );
  }
  return null;
}

function LegalFooter() {
  const { t: tr } = useTr();
  return (
    <p className={LEGAL_TEXT}>
      {tr("login.legal") + " "}
      <a
        href="#/help/terms"
        target="_blank"
        rel="noreferrer"
        className={LEGAL_LINK}
      >
        {tr("login.legal_tos")}
      </a>{" "}
      {tr("login.legal_and") + " "}
      <a
        href="#/help/privacy"
        target="_blank"
        rel="noreferrer"
        className={LEGAL_LINK}
      >
        {tr("login.legal_pp")}
      </a>
      .
    </p>
  );
}

export default function LoginPage() {
  const navigate = useRouteNavigate();
  const { isEdgeToEdge } = useWinState();
  const login = useAuth((s) => s.login);
  const signUpEmail = useAuth((s) => s.signUpEmail);
  const verifySignupOtp = useAuth((s) => s.verifySignupOtp);
  const resendSignupOtp = useAuth((s) => s.resendSignupOtp);
  const requestResetOtp = useAuth((s) => s.requestResetOtp);
  const verifyRecoveryOtp = useAuth((s) => s.verifyRecoveryOtp);
  const updatePassword = useAuth((s) => s.updatePassword);
  const { t: tr } = useTr();
  const [formMode, setFormMode] = useS<FormMode>("login");
  // minutes the link stays open, once the reset request was taken
  const [resetMinutes, setResetMinutes] = useS<number | null>(null);
  const [signupStep, setSignupStep] = useS<SignupStep>(1);
  const [emailValue, setEmailValue] = useS("");
  const [handle, setHandle] = useS("");
  const [shownName, setShownName] = useS("");
  const [secret, setSecret] = useS("");
  const [confirmSecret, setConfirmSecret] = useS("");
  const [secretVisible, setSecretVisible] = useS(false);
  const [confirmVisible, setConfirmVisible] = useS(false);
  const [busy, setBusy] = useS(false);
  const [formError, setFormError] = useS("");
  const [badField, setBadField] = useS<FieldName | null>(null);
  const [otpFlow, setOtpFlow] = useS<OtpFlow | null>(null);
  const [otpEmail, setOtpEmail] = useS("");

  useEff(() => {
    if (!formError) return;
    OLD_TOAST_IDS.forEach((id) => closeToast(id));
    notify(formError, "error", { id: "auth-error-toast" });
    const timer = window.setTimeout(() => {
      setFormError("");
      setBadField(null);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [formError]);

  const handleStatus = useHandleAvailability(
    handle,
    formMode === "register" && signupStep === 2,
  );
  const handleTaken = handleStatus === "taken";
  const resetSent = resetMinutes !== null;
  const credentialsShown = formMode !== "register" || signupStep === 1;
  const hasError = Boolean(formError);

  const switchMode = (next: FormMode) => {
    if (busy || next === formMode) return;
    setFormMode(next);
    setSignupStep(1);
    setResetMinutes(null);
    setFormError("");
    setConfirmSecret("");
  };

  const describeCode = (code: string, cause: unknown): string => {
    const key = errorKeyOf(code);
    return key ? tr(key) : authErrorText(cause);
  };
  const describeCause = (cause: unknown): string =>
    describeCode(authErrorCode(cause), cause);

  const changeEmail = (value: string) => {
    setEmailValue(value);
    if (formError) setFormError("");
  };
  const changeSecret = (value: string) => {
    setSecret(value);
    if (formError) setFormError("");
  };
  const changeConfirm = (value: string) => {
    setConfirmSecret(value);
    if (formError) setFormError("");
  };
  const changeHandle = (value: string) => {
    setHandle(value.toLowerCase().replace(/[^a-z0-9_]/g, ""));
    if (formError) setFormError("");
  };
  const changeShownName = (value: string) => {
    setShownName(value);
    if (formError) setFormError("");
  };

  const goToProfile = () => {
    const normalizedEmail = emailValue.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setFormError(tr("login.errors.email_invalid"));
      return;
    }
    if (secret.length < 8) {
      setFormError(tr("login.errors.password_min_8"));
      return;
    }
    if (secret !== confirmSecret) {
      setFormError(tr("login.errors.password_mismatch"));
      return;
    }
    setFormError("");

    // Provide friendly suggestions from email prefix if fields are empty
    const localPart = normalizedEmail.split("@")[0];
    if (!handle) {
      const autoHandle = localPart?.replace(/[^a-z0-9_]/g, "").slice(0, 30);
      if (autoHandle && autoHandle.length >= 3) {
        setHandle(autoHandle);
      }
    }
    if (!shownName && localPart) {
      setShownName(localPart);
    }

    setSignupStep(2);
  };

  const sendReset = async () => {
    if (resetSent) return;
    const normalized = emailValue.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      setFormError(tr("login.errors.email_invalid"));
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      await requestResetOtp(normalized);
      setOtpEmail(normalized);
      setOtpFlow("reset");
    } finally {
      setBusy(false);
    }
  };

  const doLogin = async () => {
    const normalized = emailValue.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized) && !HANDLE_PATTERN.test(normalized)) {
      setFormError(tr("login.errors.email_invalid"));
      return;
    }
    if (secret.length < 8) {
      setFormError(tr("login.errors.password_min_8"));
      return;
    }
    setBusy(true);
    setFormError("");
    try {
      await login(normalized, secret);
      navigate("/", { replace: true });
    } catch (nextError) {
      if (authErrorCode(nextError) === "email_not_confirmed") {
        setOtpEmail(normalized);
        setOtpFlow("signup");
        setFormError("");
      } else {
        setFormError(describeCause(nextError));
      }
    } finally {
      setBusy(false);
    }
  };

  const createAccount = async () => {
    const normalizedEmail = emailValue.trim().toLowerCase();
    const normalizedUsername = handle.trim().toLowerCase();
    const cleanDisplayName = shownName.trim();

    if (!HANDLE_PATTERN.test(normalizedUsername)) {
      setBadField("username");
      setFormError(tr("login.errors.username_invalid"));
      return;
    }
    if (handleTaken) {
      setBadField("username");
      setFormError(tr("login.errors.username_taken"));
      return;
    }
    if (!cleanDisplayName) {
      setBadField("displayName");
      setFormError(tr("login.errors.display_name_required"));
      return;
    }

    setBusy(true);
    setFormError("");
    try {
      const needsConfirmation = await (async () => {
        try {
          const result = await signUpEmail(
            normalizedEmail,
            secret,
            normalizedUsername,
            cleanDisplayName,
          );
          return result.needsConfirmation;
        } catch (signUpError) {
          if (isEmailTaken(signUpError)) throw signUpError;
          throw signUpError;
        }
      })();
      if (needsConfirmation === true) {
        setOtpEmail(normalizedEmail);
        setOtpFlow("signup");
        return;
      }
      if (needsConfirmation === false) {
        navigate("/", { replace: true });
        return;
      }
    } catch (nextError) {
      const code = authErrorCode(nextError);
      if (code === "email_already_used") {
        setSignupStep(1);
        setFormError(tr("login.errors.email_already_used"));
      } else {
        if (
          code === "username_taken" ||
          code === "username_reserved" ||
          code === "invalid_username"
        ) {
          setBadField("username");
        }
        if (code === "invalid_input") setBadField("displayName");
        setFormError(describeCause(nextError));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    setBadField(null);

    if (formMode === "forgot") {
      await sendReset();
      return;
    }
    if (formMode === "login") {
      await doLogin();
      return;
    }
    if (signupStep === 1) {
      goToProfile();
      return;
    }
    await createAccount();
  };

  const heading =
    formMode === "forgot"
      ? resetSent
        ? tr("login.reset_sent_title")
        : tr("login.reset_title")
      : formMode === "login"
        ? tr("login.auth_title_login")
        : signupStep === 1
          ? tr("login.auth_title_register")
          : tr("login.profile_setup_title");
  const subheading =
    formMode === "forgot"
      ? resetSent
        ? tr("login.reset_sent_subtitle", { minutes: resetMinutes })
        : tr("login.reset_subtitle")
      : formMode === "login"
        ? tr("login.auth_subtitle_login")
        : signupStep === 1
          ? tr("login.auth_subtitle_register")
          : tr("login.profile_setup_subtitle");

  const handleDialogDone = () => {
    setOtpFlow(null);
    if (formMode === "forgot") switchMode("login");
  };

  return (
    <main
      className={mergeClasses(
        FRAME_BASE,
        isEdgeToEdge ? FRAME_EDGE : FRAME_WINDOWED,
      )}
    >
      <WindowBar variant="glass" isFullscreen />

      <section className={LAYOUT_GRID}>
        <BrandSide />

        <div className={SCROLL_COL}>
          <div className={FORM_COL}>
            <div className={HEADING_BLOCK}>
              <h1 className={HEADING}>{heading}</h1>
              <p className={INTRO_TEXT}>{subheading}</p>
            </div>
            <div className={FORM_BODY}>
              {formMode === "login" ||
              (formMode === "register" && signupStep === 1) ? (
                <SocialButtons
                  disabled={busy}
                  onSignedIn={() => navigate("/", { replace: true })}
                />
              ) : null}
              <form noValidate onSubmit={handleSubmit} className={FORM_ROW}>
                <Presence initial={false}>
                  {credentialsShown ? (
                    <M.div
                      key="step-credentials"
                      {...SLIDE_MOTION}
                      className={STEP_BOX}
                    >
                      {formMode === "forgot" && resetSent ? (
                        <ResetNoticeCard email={emailValue} />
                      ) : (
                        <EmailInput
                          mode={formMode}
                          email={emailValue}
                          locked={resetSent}
                          disabled={busy}
                          invalid={hasError}
                          onEmailChange={changeEmail}
                        />
                      )}

                      <Presence initial={false}>
                        {formMode !== "forgot" && (
                          <M.div
                            key="password"
                            {...SLIDE_MOTION}
                            className={STEP_BOX}
                          >
                            <PasswordInput
                              mode={formMode}
                              password={secret}
                              visible={secretVisible}
                              disabled={busy}
                              invalid={hasError}
                              onPasswordChange={changeSecret}
                              onToggleVisible={() =>
                                setSecretVisible((v) => !v)
                              }
                              onForgot={() => switchMode("forgot")}
                            />
                          </M.div>
                        )}
                      </Presence>

                      <Presence initial={false}>
                        {formMode === "register" && (
                          <M.div {...SLIDE_MOTION} className={PLAIN_BOX}>
                            <ConfirmInput
                              value={confirmSecret}
                              visible={confirmVisible}
                              disabled={busy}
                              invalid={hasError}
                              onChange={changeConfirm}
                              onToggleVisible={() =>
                                setConfirmVisible((v) => !v)
                              }
                            />
                          </M.div>
                        )}
                      </Presence>
                    </M.div>
                  ) : (
                    <M.div
                      key="step-profile"
                      {...SLIDE_MOTION}
                      className={STEP_BOX}
                    >
                      <HandleInputs
                        username={handle}
                        displayName={shownName}
                        status={handleStatus}
                        taken={handleTaken}
                        error={formError}
                        errorField={badField}
                        disabled={busy}
                        onUsernameChange={changeHandle}
                        onDisplayNameChange={changeShownName}
                      />
                    </M.div>
                  )}
                </Presence>

                <div className={ACTION_GAP}>
                  {formMode === "forgot" && resetSent && (
                    <p role="status" className="sr-only">
                      {subheading}
                    </p>
                  )}
                </div>

                {/* action buttons */}
                <FooterActions
                  mode={formMode}
                  resetSent={resetSent}
                  registerStep={signupStep}
                  submitting={busy}
                  usernameTaken={handleTaken}
                  onSelectMode={switchMode}
                  onRegisterBack={() => {
                    setFormError("");
                    setSignupStep(1);
                  }}
                />
              </form>
              <SwitchPrompt
                mode={formMode}
                disabled={busy}
                onSelectMode={switchMode}
              />
            </div>
          </div>

          {/* bottom legal note */}
          <LegalFooter />
        </div>
      </section>
      {otpFlow ? (
        <VerifyEmailDialog
          mode={otpFlow === "reset" ? "reset" : "signup"}
          email={otpEmail}
          onClose={() => setOtpFlow(null)}
          onVerify={async (code) => {
            if (otpFlow === "reset") await verifyRecoveryOtp(otpEmail, code);
            else await verifySignupOtp(otpEmail, code);
          }}
          onResend={
            otpFlow === "signup"
              ? async () => {
                  await resendSignupOtp(otpEmail);
                }
              : undefined
          }
          onUpdatePassword={async (pw) => {
            await updatePassword(pw);
          }}
          onDone={handleDialogDone}
        />
      ) : null}
    </main>
  );
}
