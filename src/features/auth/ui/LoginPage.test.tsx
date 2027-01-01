import * as React from "react";
import {
  describe as suite,
  it as spec,
  expect as assert,
  vi,
  beforeEach as setup,
  afterEach as teardown,
} from "vitest";
import * as rootClient from "react-dom/client";
import { act as flushAct } from "react";
import LoginScreen from "./LoginPage";

const carolEmail = "carol@example.com";
const carolUser = {
  id: "1",
  email: carolEmail,
  username: "carol_sound",
  displayName: "Carol",
};
const doc = document;
const DOC_FOLLOWING = Node.DOCUMENT_POSITION_FOLLOWING;
const BUBBLE_OPTS = { bubbles: true };
const CANCELABLE_OPTS = { bubbles: true, cancelable: true };

const stubNavigate = vi.fn();
const stubShowToast = vi.hoisted(() => vi.fn());
const stubLogin = vi.fn();

// the form reports errors through a toast instead of inline text
vi.mock("@/shared/ui", async (loadOriginal) => ({
  ...(await loadOriginal<typeof import("@/shared/ui")>()),
  showToast: stubShowToast,
}));

const latestToast = (): string | undefined =>
  stubShowToast.mock.calls.at(-1)?.[0] as string | undefined;
const stubRegister = vi.fn();
const stubRequestResetLink = vi.fn();

vi.mock("../lib/passwordReset", async (loadOriginal) => ({
  ...(await loadOriginal<typeof import("../lib/passwordReset")>()),
  requestResetLink: (...args: unknown[]) => stubRequestResetLink(...args),
}));

const stubUsernameStatus = vi.fn(() => "idle");

vi.mock("../hooks/useUsernameAvailability", () => {
  return { useUsernameAvailability: () => stubUsernameStatus() };
});

vi.mock("react-router-dom", () => {
  return { useNavigate: () => stubNavigate };
});

vi.mock("framer-motion", () => {
  const PassThrough = ({ children }: any) => <>{children}</>;
  const MotionDiv = ({ children, className, style, ...rest }: any) => (
    <div className={className} style={style} {...rest}>
      {children}
    </div>
  );
  const MotionP = ({ children, className, style, ...rest }: any) => (
    <p className={className} style={style} {...rest}>
      {children}
    </p>
  );
  return {
    AnimatePresence: PassThrough,
    motion: { div: MotionDiv, p: MotionP },
  };
});

vi.mock("../store/authStore", () => {
  return {
    useAuthStore: (pick: any) =>
      pick({
        login: stubLogin,
        register: stubRegister,
        status: "anonymous",
        user: null,
      }),
    getAuthErrorCode: (failure: any) =>
      failure?.code ? failure.code.toLowerCase() : "server_unavailable",
    authErrorMessage: (failure: any) => failure?.message || "An error occurred",
  };
});

vi.mock("@/languages", () => {
  const LONG_TEXT = {
    subtitleLogin: "Sign in and pick up right where you left off." as const,
    subtitleRegister:
      "Create an account and start building your personal library." as const,
    profileSubtitle: "Choose your unique handle and display name." as const,
    passwordMin: "Password must contain at least 8 characters." as const,
    usernameInvalid:
      "Username must be 3-30 lowercase letters, numbers, or underscores." as const,
    usernameTaken:
      "This username is already taken. Please choose another." as const,
    usernameHint: "3-30 lowercase characters, numbers or underscores." as const,
    resetSubtitle:
      "If an account with this email exists, we sent a link. Check your inbox, it expires in {minutes} minutes." as const,
    resetCardHint:
      "Didn't get it? Check your spam folder or try again in a few minutes." as const,
  };

  const translationPairs: Array<[string, string]> = [
    ["login.auth_title_login", "Your music, your way"],
    ["login.auth_subtitle_login", LONG_TEXT.subtitleLogin],
    ["login.auth_title_register", "Join Air"],
    ["login.auth_subtitle_register", LONG_TEXT.subtitleRegister],
    ["login.profile_setup_title", "Set up your profile"],
    ["login.profile_setup_subtitle", LONG_TEXT.profileSubtitle],
    ["login.btn_continue", "Continue"],
    ["login.btn_back", "Back"],
    ["login.label_email", "Email"],
    ["login.label_username", "Username (@handle)"],
    ["login.placeholder_username", "soundwave"],
    ["login.label_display_name", "Display Name"],
    ["login.placeholder_display_name", "Your name or alias"],
    ["login.label_password", "Password"],
    ["login.label_confirm_password", "Confirm password"],
    ["login.placeholder_email", "you@example.com"],
    ["login.placeholder_password", "Your password"],
    ["login.placeholder_password_new", "At least 8 characters"],
    ["login.placeholder_confirm", "Repeat your password"],
    ["login.btn_sign_in", "Sign in"],
    ["login.btn_signing_in", "Signing in…"],
    ["login.btn_create_account", "Create account"],
    ["login.btn_creating_account", "Creating account…"],
    ["login.separator_or", "or"],
    ["login.have_account", "Already have an account?"],
    ["login.have_account_action", "Sign in"],
    ["login.legal", "By continuing, you agree to the"],
    ["login.legal_tos", "Terms of Service"],
    ["login.legal_and", "and"],
    ["login.legal_pp", "Privacy Policy"],
    ["login.errors.email_invalid", "Enter a valid email address."],
    ["login.errors.password_min_8", LONG_TEXT.passwordMin],
    ["login.errors.password_mismatch", "Passwords do not match."],
    ["login.errors.username_invalid", LONG_TEXT.usernameInvalid],
    ["login.errors.username_taken", LONG_TEXT.usernameTaken],
    ["login.errors.display_name_required", "Display name is required."],
    ["login.username_hint", LONG_TEXT.usernameHint],
    ["login.forgot_password", "Forgot password?"],
    ["login.reset_title", "Reset your password"],
    ["login.btn_send_link", "Send link"],
    ["login.reset_sent_title", "Check your inbox"],
    ["login.reset_sent_subtitle", LONG_TEXT.resetSubtitle],
    ["login.btn_back_to_sign_in", "Back to sign in"],
    ["login.reset_sent_card_title", "Email on its way"],
    ["login.reset_sent_card_hint", LONG_TEXT.resetCardHint],
    ["common.error_too_many", "Too many requests. Wait a bit and try again."],
    ["login.username_checking", "Checking if this username is free..."],
    ["login.username_available", "This username is free."],
  ];
  const translations: Record<string, string> =
    Object.fromEntries(translationPairs);

  return {
    LOCALE_OPTIONS: (
      [
        ["en", "English"],
        ["ru", "Русский"],
        ["uk", "Українська"],
      ] as Array<[string, string]>
    ).map(([value, caption]) => ({ value, label: caption })),
    useTranslation: () => ({
      locale: "en",
      setLocale: vi.fn(),
      t: (msgKey: string, vars?: Record<string, any>) => {
        let message = translations[msgKey] || msgKey;
        if (vars) {
          for (const [tokenName, tokenValue] of Object.entries(vars)) {
            message = message.replace(`{${tokenName}}`, String(tokenValue));
          }
        }
        return message;
      },
    }),
  };
});

vi.mock("@/features/navigation/ui/WindowControls", () => {
  const WindowControlsStub = () => <div data-testid="window-controls" />;
  return { default: WindowControlsStub };
});

vi.mock("react-apple-emojis", () => {
  const EmojiStub = () => <span data-testid="emoji" />;
  return { Emoji: EmojiStub };
});

suite("LoginPage Multi-Step Registration Flow", () => {
  let host: HTMLDivElement;
  let tree: rootClient.Root;

  const profileNotices = {
    taken: "This username is already taken. Please choose another.",
    checking: "Checking if this username is free...",
    free: "This username is free.",
  };

  setup(() => {
    vi.clearAllMocks();
    stubUsernameStatus.mockReturnValue("idle");
    host = doc.createElement("div");
    doc.body.appendChild(host);
    tree = rootClient.createRoot(host);
  });

  teardown(async () => {
    await flushAct(async () => {
      tree.unmount();
    });
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  });

  const mountPage = () =>
    flushAct(async () => {
      tree.render(<LoginScreen />);
    });

  /** Types a value like a user would, via the native input setter. */
  const writeInto = (selector: string, text: string) => {
    const field = host.querySelector(selector) as HTMLInputElement;
    const descriptor = Object.getOwnPropertyDescriptor(
      globalThis.HTMLInputElement.prototype,
      "value",
    );
    descriptor?.set?.call(field, text);
    field.dispatchEvent(new Event("input", BUBBLE_OPTS));
  };

  const sendForm = async () => {
    await flushAct(async () => {
      host
        .querySelector("form")
        ?.dispatchEvent(new Event("submit", CANCELABLE_OPTS));
    });
  };

  const findButton = (caption: string) =>
    Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes(caption),
    );

  const tapButton = async (caption: string) => {
    const trigger = findButton(caption);
    await flushAct(async () => {
      trigger?.dispatchEvent(new MouseEvent("click", BUBBLE_OPTS));
    });
  };

  const switchToRegister = () => tapButton("Create account");

  const enterCredentials = async (
    email: string,
    password: string,
    confirmation: string,
  ) => {
    await flushAct(async () => {
      writeInto("#auth-email", email);
      writeInto("#auth-password", password);
      writeInto("#auth-confirm", confirmation);
    });
  };

  const sendProfile = async (handle: string, name: string) => {
    await flushAct(async () => {
      writeInto("#auth-username", handle);
      writeInto("#auth-display-name", name);
    });
    await sendForm();
  };

  spec("renders in Login mode by default", async () => {
    await mountPage();

    assert(host.querySelector("#auth-email")).not.toBeNull();
    assert(host.querySelector("#auth-password")).not.toBeNull();
    assert(host.querySelector("#auth-confirm")).toBeNull();
    assert(host.querySelector("#auth-username")).toBeNull();
    assert(findButton("Create account")).toBeDefined();
  });

  spec(
    "accepts a username-or-email login identifier and shows a styled error for junk",
    async () => {
      await mountPage();

      const formNode = host.querySelector("form") as HTMLFormElement;
      assert(formNode.noValidate).toBe(true);

      const mailInput = host.querySelector("#auth-email") as HTMLInputElement;
      const writeNativeValue = Object.getOwnPropertyDescriptor(
        globalThis.HTMLInputElement.prototype,
        "value",
      )!.set!;
      await flushAct(async () => {
        writeNativeValue.call(mailInput, "d sf!");
        mailInput.dispatchEvent(new Event("input", BUBBLE_OPTS));
      });
      await flushAct(async () => {
        formNode.dispatchEvent(new Event("submit", CANCELABLE_OPTS));
      });

      assert(latestToast()).toContain("Enter a valid email address");
      assert(stubLogin).not.toHaveBeenCalled();
    },
  );

  spec("switches to Register Step 1 when clicking Create Account", async () => {
    await mountPage();
    await switchToRegister();

    assert(host.textContent).toContain("Join Air");
    assert(host.querySelector("#auth-email")).not.toBeNull();
    assert(host.querySelector("#auth-password")).not.toBeNull();
    assert(host.querySelector("#auth-confirm")).not.toBeNull();
    assert(host.querySelector("#auth-username")).toBeNull();
  });

  spec("validates Step 1 credentials before advancing to Step 2", async () => {
    await mountPage();
    await switchToRegister();

    // first try with an empty email
    await sendForm();

    assert(latestToast()).toContain("Enter a valid email address");
    assert(host.textContent).toContain("Join Air");

    // now a valid email with passwords that differ
    await enterCredentials(
      "alice@example.com",
      "password123",
      "mismatchedpass",
    );
    await sendForm();

    assert(latestToast()).toContain("Passwords do not match");
    assert(host.textContent).toContain("Join Air");

    // correct the confirmation and send Step 1
    await flushAct(async () => {
      writeInto("#auth-confirm", "password123");
    });
    await sendForm();

    // moved on to the second step
    assert(host.textContent).toContain("Set up your profile");
    assert(host.textContent).toContain("Set up your profile");
    assert(host.querySelector("#auth-username")).not.toBeNull();
    assert(host.querySelector("#auth-display-name")).not.toBeNull();
  });

  spec("navigates back to Step 1 when Back button is clicked", async () => {
    await mountPage();
    await switchToRegister();
    await enterCredentials(
      "bob@example.com",
      "securepassword",
      "securepassword",
    );
    await sendForm();

    assert(host.textContent).toContain("Set up your profile");

    // press the back control
    await tapButton("Back");

    assert(host.textContent).toContain("Join Air");
    assert((host.querySelector("#auth-email") as HTMLInputElement)?.value).toBe(
      "bob@example.com",
    );
  });

  spec("submits registration on Step 2", async () => {
    stubRegister.mockResolvedValueOnce({ user: carolUser });

    await mountPage();
    await switchToRegister();
    await enterCredentials("carol@example.com", "password123", "password123");
    await sendForm();
    await sendProfile("carol_sound", "Carol Music");

    assert(stubRegister).toHaveBeenCalledWith(
      "carol@example.com",
      "password123",
      "carol_sound",
      "Carol Music",
    );
    assert(stubNavigate).toHaveBeenCalledWith("/", { replace: true });
  });

  spec(
    "shows a taken username under the username field, not under the display name",
    async () => {
      stubRegister.mockRejectedValueOnce({ code: "USERNAME_TAKEN" });
      await mountPage();

      await switchToRegister();
      await enterCredentials("carol@example.com", "password123", "password123");
      await sendForm();
      await sendProfile("admin", "Carol");

      const errorNode = host.querySelector("#auth-form-error");
      const handleInput = host.querySelector("#auth-username");
      const nameInput = host.querySelector("#auth-display-name");
      assert(errorNode?.textContent).toBeTruthy();
      assert(host.querySelector("#auth-username-hint")).toBeNull();
      assert(
        handleInput!.compareDocumentPosition(errorNode!) & DOC_FOLLOWING,
      ).toBeTruthy();
      assert(
        errorNode!.compareDocumentPosition(nameInput!) & DOC_FOLLOWING,
      ).toBeTruthy();
      assert(nameInput?.getAttribute("aria-invalid")).toBe("false");
    },
  );

  suite("forgot password", () => {
    const findExactButton = (caption: string) =>
      Array.from(host.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === caption,
      );
    const tapExact = async (caption: string) => {
      await flushAct(async () => {
        findExactButton(caption)?.dispatchEvent(
          new MouseEvent("click", BUBBLE_OPTS),
        );
      });
    };
    const writeEmail = async (address: string) => {
      await flushAct(async () => {
        writeInto("#auth-email", address);
      });
    };
    const notices = {
      resetSent:
        "If an account with this email exists, we sent a link. Check your inbox, it expires in 30 minutes." as const,
    };

    spec(
      "opens the request form from sign-in with only the email field",
      async () => {
        await mountPage();
        await tapExact("Forgot password?");

        assert(host.textContent).toContain("Reset your password");
        assert(host.querySelector("#auth-email")).not.toBeNull();
        assert(host.querySelector("#auth-password")).toBeNull();
        assert(findExactButton("Send link")).toBeDefined();
        assert(findExactButton("Forgot password?")).toBeUndefined();
      },
    );

    spec("validates the email before asking the api", async () => {
      await mountPage();
      await tapExact("Forgot password?");
      await writeEmail("nope");
      await sendForm();

      assert(latestToast()).toContain("Enter a valid email address");
      assert(stubRequestResetLink).not.toHaveBeenCalled();
    });

    spec(
      "shows the neutral confirmation and goes back to sign-in with the email kept",
      async () => {
        stubRequestResetLink.mockResolvedValueOnce({
          kind: "sent",
          expiresInMinutes: 30,
        });
        await mountPage();
        await tapExact("Forgot password?");
        await writeEmail("alice@example.com");
        await sendForm();

        assert(stubRequestResetLink).toHaveBeenCalledWith("alice@example.com");
        assert(host.textContent).toContain("Check your inbox");
        assert(host.textContent).toContain(notices.resetSent);
        assert(host.querySelector("#auth-email")).toBeNull();
        assert(host.textContent).toContain("Email on its way");
        assert(host.textContent).toContain("alice@example.com");
        // submitting again sends nothing new
        await sendForm();
        assert(stubRequestResetLink).toHaveBeenCalledTimes(1);

        await tapExact("Back to sign in");
        assert(host.querySelector("#auth-password")).not.toBeNull();
        assert(
          (host.querySelector("#auth-email") as HTMLInputElement).value,
        ).toBe("alice@example.com");
      },
    );

    spec(
      "shows the rate limit message on 429 and stays on the form",
      async () => {
        stubRequestResetLink.mockResolvedValueOnce({
          kind: "error",
          code: "rate_limited",
          error: new Error("429"),
        });
        await mountPage();
        await tapExact("Forgot password?");
        await writeEmail("alice@example.com");
        await sendForm();

        assert(latestToast()).toBe(
          "Too many requests. Wait a bit and try again.",
        );
        assert(findExactButton("Send link")).toBeDefined();
      },
    );

    spec("goes back to sign-in with Back", async () => {
      await mountPage();
      await tapExact("Forgot password?");
      await tapExact("Back");
      assert(host.querySelector("#auth-password")).not.toBeNull();
      assert(host.textContent).toContain("Your music, your way");
    });
  });

  async function reachProfileStep() {
    await mountPage();
    await switchToRegister();
    await enterCredentials("carol@example.com", "password123", "password123");
    await sendForm();
  }

  spec(
    "says a username is taken while typing and blocks creating the account",
    async () => {
      stubUsernameStatus.mockReturnValue("taken");
      await reachProfileStep();

      const errorNode = host.querySelector("#auth-form-error");
      assert(errorNode?.textContent).toBe(profileNotices.taken);
      assert(errorNode?.getAttribute("role")).toBe("alert");
      assert(
        host.querySelector("#auth-username")?.getAttribute("aria-invalid"),
      ).toBe("true");

      const submitButtons = Array.from(
        host.querySelectorAll('button[type="submit"]'),
      );
      const submitBtn = submitButtons.at(-1) as HTMLButtonElement;
      assert(submitBtn.disabled).toBe(true);

      await sendForm();
      assert(stubRegister).not.toHaveBeenCalled();
    },
  );

  spec(
    "tells the user while checking and when the username is free",
    async () => {
      stubUsernameStatus.mockReturnValue("checking");
      await reachProfileStep();
      assert(host.querySelector("#auth-username-hint")?.textContent).toBe(
        profileNotices.checking,
      );

      stubUsernameStatus.mockReturnValue("available");
      await flushAct(async () => {
        writeInto("#auth-username", "carol_free");
      });
      assert(host.querySelector("#auth-username-hint")?.textContent).toBe(
        profileNotices.free,
      );
    },
  );
});
