import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { I18nProvider } from "@/languages";
import EnvironmentWarning from "./EnvironmentWarning";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function renderWarning() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <I18nProvider>
        <EnvironmentWarning />
      </I18nProvider>,
    );
  });
  return { host, root };
}

function createStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, value),
  };
}

const clearBridge = () => {
  delete (window as unknown as Record<string, unknown>).airElectron;
};

describe("EnvironmentWarning", () => {
  let mounts: { host: HTMLElement; root: Root }[] = [];
  const show = () => {
    const mounted = renderWarning();
    mounts.push(mounted);
    return mounted.host;
  };

  beforeEach(() => {
    mounts = [];
    vi.stubGlobal("localStorage", createStorage());
    vi.stubGlobal("sessionStorage", createStorage());
    clearBridge();
  });

  afterEach(() => {
    for (const { host, root } of mounts) {
      act(() => root.unmount());
      host.remove();
    }
    clearBridge();
    vi.unstubAllGlobals();
  });

  it("warns in a plain browser and hides after skip", () => {
    const host = show();
    const banner = host.querySelector("button");
    expect(banner).not.toBeNull();
    expect(host.textContent).toMatch(/Electron/);
    act(() => {
      banner!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect([
      sessionStorage.getItem("air:env-warning-skipped"),
      host.textContent,
    ]).toEqual(["1", ""]);
  });

  it("stays silent inside electron", () => {
    (window as unknown as Record<string, unknown>).airElectron = {};
    expect(show().textContent).toBe("");
  });
});
