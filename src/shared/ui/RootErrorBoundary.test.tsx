import React, { useState, act } from "react";
import {
  describe as suite,
  it as scenario,
  expect as check,
  vi,
  beforeEach,
  afterEach,
} from "vitest";
import { createRoot as makeRoot, type Root } from "react-dom/client";
import { RootErrorBoundary as Boundary } from "./index";

const EXPLOSION = "Simulated component explosion";
const ERROR_LINE = "Error: Simulated component explosion";
const CHILD_TEXT = "Child content rendered normally";
const CUSTOM_ID = "custom-fallback";
const STACK_LABEL = "JavaScript call stack";

function FragileChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error(EXPLOSION);
  }
  return <div data-testid="child">{CHILD_TEXT}</div>;
}

suite("RootErrorBoundary", () => {
  let host: HTMLDivElement;
  let root: Root;
  const realConsoleError = console.error;

  beforeEach(() => {
    // keep React boundary noise out of the console while testing
    console.error = vi.fn();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = makeRoot(host);
  });

  afterEach(async () => {
    console.error = realConsoleError;
    await act(async () => {
      root.unmount();
    });
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  });

  async function mount(node: React.ReactNode) {
    await act(async () => {
      root.render(node);
    });
  }

  function findButton(label: string) {
    const found = Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes(label),
    );
    check(found).toBeDefined();
    return found;
  }

  async function pressButton(label: string) {
    const btn = findButton(label);
    await act(async () => {
      btn?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }

  function renderTree(
    extra: Partial<React.ComponentProps<typeof Boundary>> = {},
  ) {
    return (
      <Boundary {...extra}>
        <FragileChild shouldThrow={true} />
      </Boundary>
    );
  }

  scenario("renders children when no error occurs", async () => {
    await mount(
      <Boundary>
        <FragileChild shouldThrow={false} />
      </Boundary>,
    );

    const child = host.querySelector('[data-testid="child"]');
    check(child).not.toBeNull();
    check(child?.textContent).toBe(CHILD_TEXT);
  });

  scenario("catches error and renders the default fallback UI", async () => {
    const onError = vi.fn();
    await mount(renderTree({ onError }));

    check(onError).toHaveBeenCalledTimes(1);
    check(onError.mock.calls[0][0].message).toBe(EXPLOSION);

    check(host.querySelector('[role="alert"]')).not.toBeNull();
    for (const label of [
      "Air hit a snag",
      "Restart the app",
      "Try once more",
      "Back to the start",
    ]) {
      check(host.textContent).toContain(label);
    }
  });

  scenario("renders custom fallback function when provided", async () => {
    await mount(
      renderTree({
        fallback: ({ error: failure, resetErrorBoundary: reset }) => (
          <div data-testid={CUSTOM_ID}>
            <span>Error: {failure.message}</span>
            <button onClick={reset}>Custom Reset</button>
          </div>
        ),
      }),
    );

    const fallbackEl = host.querySelector('[data-testid="custom-fallback"]');
    check(fallbackEl).not.toBeNull();
    check(fallbackEl?.textContent).toContain(ERROR_LINE);
  });

  scenario(
    "resets error boundary state when Try once more is clicked",
    async () => {
      const onReset = vi.fn();

      function ToggleChild() {
        const [broken, setBroken] = useState(true);
        return (
          <Boundary
            onReset={() => {
              onReset();
              setBroken(false);
            }}
          >
            <FragileChild shouldThrow={broken} />
          </Boundary>
        );
      }

      await mount(<ToggleChild />);

      check(host.querySelector('[role="alert"]')).not.toBeNull();
      await pressButton("Try once more");

      check(onReset).toHaveBeenCalledTimes(1);
      check(host.querySelector('[data-testid="child"]')).not.toBeNull();
    },
  );

  scenario("toggles technical error details view", async () => {
    await mount(renderTree());

    check(host.textContent).not.toContain(STACK_LABEL);
    await pressButton("Show the technical bits");

    check(host.textContent).toContain(STACK_LABEL);
    check(host.textContent).toContain(EXPLOSION);
  });

  scenario("copies error details to clipboard", async () => {
    const clipWriter = vi.fn().mockResolvedValue(undefined);
    const clipboardStub = { writeText: clipWriter };
    Object.assign(navigator, { clipboard: clipboardStub });

    await mount(renderTree());
    await pressButton("Copy the error info");

    check(clipWriter).toHaveBeenCalledTimes(1);
    const copied = clipWriter.mock.calls[0][0] as string;
    check(copied).toContain("Air desktop app error report");
    check(copied).toContain(EXPLOSION);
  });
});
