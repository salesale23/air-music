// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { useCatalogSearch } from "./useCatalogSearch";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let renders = 0;

function Probe({ query }: { query: string }) {
  renders += 1;
  // mirrors the catalog hooks: fresh ports object and fresh emptyPartial literal each render
  useCatalogSearch<string>(query, {
    enabled: true,
    debounceMs: 10,
    emptyPartial: {},
    run: async () => [],
    resetExtra: () => undefined,
  });
  return null;
}

describe("useCatalogSearch", () => {
  let container: HTMLDivElement;
  let root: Root;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    renders = 0;
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    errorSpy.mockRestore();
  });

  it("does not re-run the reset effect when callers pass a fresh emptyPartial literal", () => {
    act(() => root.render(<Probe query="" />));
    const afterMount = renders;
    act(() => root.render(<Probe query="a" />));
    const afterShortQuery = renders;

    expect(afterMount).toBeLessThan(5);
    expect(afterShortQuery - afterMount).toBeLessThan(5);
    expect(
      errorSpy.mock.calls.some((args: unknown[]) => String(args[0]).includes("Maximum update depth")),
    ).toBe(false);
  });
});
