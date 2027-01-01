import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";

vi.mock("framer-motion", () => {
  const cache: Record<string, unknown> = {};
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => (
      <>{children}</>
    ),
    motion: new Proxy(
      {},
      {
        get: (_target, prop: string) => {
          if (!cache[prop]) {
            cache[prop] = React.forwardRef(
              (
                {
                  children,
                  initial: _initial,
                  animate: _animate,
                  exit: _exit,
                  transition: _transition,
                  ...props
                }: Record<string, unknown> & { children?: React.ReactNode },
                ref,
              ) => React.createElement(prop, { ref, ...props }, children),
            );
          }
          return cache[prop];
        },
      },
    ),
  };
});

vi.mock("@/languages", () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key} ${JSON.stringify(values)}` : key,
  }),
}));

const deleteAccountMock = vi.fn();
vi.mock("@/shared/api", () => ({
  api: {
    deleteAccount: (...args: unknown[]) => deleteAccountMock(...args),
  },
  ApiError: class ApiError extends Error {
    code?: string;
    status?: number;
    constructor(message: string, code?: string, status?: number) {
      super(message);
      this.code = code;
      this.status = status;
    }
  },
}));

import { AccountDeleteDialog } from "./AccountDeleteDialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

function setInputValue(input: HTMLInputElement, value: string) {
  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  nativeInputValueSetter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

const SUBMIT = 'button[type="submit"]' as const;

describe("AccountDeleteDialog", () => {
  let host: HTMLDivElement;
  let root: Root;

  const renderDialog = (hasPassword: boolean, onDeleted = vi.fn()) => {
    act(() => {
      root.render(
        <AccountDeleteDialog
          open={true}
          hasPassword={hasPassword}
          handle="@lifemarried"
          onClose={vi.fn()}
          onDeleted={onDeleted}
        />,
      );
    });
    return {
      onDeleted,
      input: document.querySelector("input") as HTMLInputElement,
      button: document.querySelector(SUBMIT) as HTMLButtonElement,
    };
  };

  const type = (input: HTMLInputElement, value: string) => {
    act(() => {
      setInputValue(input, value);
    });
  };

  beforeEach(() => {
    deleteAccountMock.mockReset();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("does not render a placeholder that mimics typed handle confirmation", () => {
    const { input } = renderDialog(false);
    expect(input).not.toBeNull();
    expect(input.placeholder).toBe("");
    expect(input.value).toBe("");
  });

  it("disables delete button until matching handle is entered, then calls api.deleteAccount", async () => {
    deleteAccountMock.mockResolvedValueOnce(undefined);
    const { input, button, onDeleted } = renderDialog(false);
    expect(button.disabled).toBe(true);

    // Typing without @ should also be accepted as matching
    type(input, "lifemarried");
    expect(button.disabled).toBe(false);

    await act(async () => {
      button.click();
    });

    expect(deleteAccountMock).toHaveBeenCalledWith({
      confirmation: "lifemarried",
    });
    expect(onDeleted).toHaveBeenCalled();
  });

  it("requires password when hasPassword is true and passes password to api.deleteAccount", async () => {
    deleteAccountMock.mockResolvedValueOnce(undefined);
    const { input, button, onDeleted } = renderDialog(true);
    expect(input.type).toBe("password");
    expect(button.disabled).toBe(true);

    type(input, "secret123");
    expect(button.disabled).toBe(false);

    await act(async () => {
      button.click();
    });

    expect(deleteAccountMock).toHaveBeenCalledWith({ password: "secret123" });
    expect(onDeleted).toHaveBeenCalled();
  });
});
