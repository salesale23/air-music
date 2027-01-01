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

vi.mock("@/shared/utils/cacheManager", () => ({
  formatStorageBytes: (bytes: number) => `${bytes} B`,
}));

import { SignOutDialog } from "./SignOutDialog";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const findButton = (text: string) => {
  const match = [...document.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === text,
  );
  if (!match) throw new Error(`no button "${text}"`);
  return match as HTMLButtonElement;
};

const keepToggle = () =>
  document.querySelector(
    'button[aria-label="settings.storage.sign_out_keep_toggle"]',
  ) as HTMLButtonElement;

describe("SignOutDialog", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onSignOut = vi.fn();
  const onCancel = vi.fn();

  const render = (open = true) =>
    act(() => {
      root.render(
        <SignOutDialog
          open={open}
          songCount={12}
          bytes={300}
          onCancel={onCancel}
          onSignOut={onSignOut}
        />,
      );
    });

  const click = (element: HTMLElement) => act(() => element.click());

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    onSignOut.mockReset();
    onCancel.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = "";
  });

  it("removes downloads unless the user turns keeping on", () => {
    render();
    expect(document.body.textContent).toContain(
      "settings.storage.sign_out_desc_remove",
    );
    click(findButton("settings.storage.sign_out_confirm"));
    expect(onSignOut).toHaveBeenCalledWith(false, false);
  });

  it("keeps downloads and remembers the choice from the quiet button", () => {
    render();
    click(keepToggle());
    expect(document.body.textContent).toContain(
      "settings.storage.sign_out_desc_keep",
    );
    click(findButton("settings.storage.sign_out_dont_ask"));
    expect(onSignOut).toHaveBeenCalledWith(true, true);
  });

  it("cancels without signing out", () => {
    render();
    click(findButton("common.cancel"));
    expect(onCancel).toHaveBeenCalled();
    expect(onSignOut).not.toHaveBeenCalled();
  });

  it("starts from remove every time it opens", () => {
    render();
    click(keepToggle());
    render(false);
    render(true);
    click(findButton("settings.storage.sign_out_confirm"));
    expect(onSignOut).toHaveBeenCalledWith(false, false);
  });
});
