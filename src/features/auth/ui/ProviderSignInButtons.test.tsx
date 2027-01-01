import React, { act } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "@/shared/ui/Toast";
import { ProviderSignInButtons } from "./ProviderSignInButtons";

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mockStart = vi.fn();
const mockCancel = vi.fn();
const mockConnect = vi.fn();
const mockFinishSignUp = vi.fn();

type ProviderId = "google" | "discord";
type SignInFailure =
  "cancelled" | "expired" | "failed" | "not_configured" | "blocked" | "offline";

type MockProviderState = {
  waitingFor: ProviderId | null;
  starting: ProviderId | null;
  error: SignInFailure | null;
  link: null;
  signUp: null;
};

let mockState: MockProviderState;

vi.mock("../hooks/useProviderSignIn", () => ({
  useProviderSignIn: () => ({
    ...mockState,
    start: mockStart,
    connect: mockConnect,
    finishSignUp: mockFinishSignUp,
    cancel: mockCancel,
  }),
}));

vi.mock("@/languages", () => {
  const strings: Record<string, string> = {
    "login.providers.or": "or",
    "login.providers.waiting": "Finish signing in in your browser.",
    "login.providers.errors.cancelled": "Sign-in was cancelled in the browser",
    "common.cancel": "Cancel",
  };
  return {
    useTranslation: () => ({
      locale: "en",
      t: (key: string) => strings[key] ?? key,
    }),
  };
});

// motion-only props the stub below strips before rendering a plain div
const motionOnlyProps = vi.hoisted(() => [
  `layout`,
  `initial`,
  `animate`,
  `exit`,
  `transition`,
  `drag`,
  `dragConstraints`,
  `dragElastic`,
  `onDragStart`,
  `onDragEnd`,
]);

vi.mock("framer-motion", () => ({
  useMotionValue: (value: number) => ({ get: () => value, stop: () => {} }),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  motion: {
    div: React.forwardRef<HTMLDivElement, Record<string, unknown>>(
      ({ children, className, style, ...rest }, ref) => {
        const plainProps: Record<string, unknown> = { ...rest };
        for (const key of motionOnlyProps) delete plainProps[key];
        return (
          <div
            ref={ref}
            className={className as string | undefined}
            style={style as React.CSSProperties | undefined}
            {...(plainProps as React.HTMLAttributes<HTMLDivElement>)}
          >
            {children as React.ReactNode}
          </div>
        );
      },
    ),
  },
}));

/** Provider sign-in state before any flow has been started. */
const idleProviderState = (): MockProviderState => ({
  waitingFor: null,
  starting: null,
  error: null,
  link: null,
  signUp: null,
});

describe("ProviderSignInButtons", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mockState = idleProviderState();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  function renderButtons(tick = 0) {
    return act(async () => {
      root.render(
        <MemoryRouter>
          <ToastProvider>
            <ProviderSignInButtons
              key={0}
              disabled={tick === -1}
              onSignedIn={vi.fn()}
            />
          </ToastProvider>
        </MemoryRouter>,
      );
    });
  }

  const toastRoot = () => container.querySelector("[data-toast]");
  const toastButtons = () =>
    Array.from(toastRoot()?.querySelectorAll("button") ?? []);
  const cancelOutsideToast = () =>
    Array.from(container.querySelectorAll("button")).find(
      (btn) => !btn.closest("[data-toast]") && btn.textContent === "Cancel",
    );

  /** Text currently shown in the toast, if one is mounted. */
  const toastText = () => toastRoot()?.textContent;

  /** Clicks a control inside act, tolerating a missing target. */
  const press = async (target: HTMLElement | undefined) => {
    await act(async () => {
      target?.click();
    });
  };

  it("shows waiting state in a toast with cancel action instead of inline text", async () => {
    await renderButtons(0);
    mockState.waitingFor = "google";
    await renderButtons(1);

    const waitingText = toastText();
    expect(waitingText).toContain("Google");
    expect(waitingText).toContain("Finish signing in in your browser.");
    expect(waitingText).toContain("Cancel");
    expect(cancelOutsideToast()).toBeUndefined();

    const toastCancel = toastButtons().find((button) =>
      button.textContent?.includes("Cancel"),
    );
    expect(toastCancel).toBeDefined();

    await press(toastCancel);
    expect(mockCancel).toHaveBeenCalledTimes(1);
  });

  it("dismisses waiting toast and shows error toast when provider sign-in fails", async () => {
    await renderButtons(0);
    mockState.waitingFor = "discord";
    await renderButtons(1);
    expect(toastText()).toContain("Finish signing in in your browser.");

    mockState.waitingFor = null;
    mockState.error = "cancelled";
    await renderButtons(2);

    const shown = toastText();
    expect(shown).not.toContain("Finish signing in in your browser.");
    expect(shown).toContain("Sign-in was cancelled in the browser");
  });
});
