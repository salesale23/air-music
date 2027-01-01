import React, { act } from "react";
import { describe, it, expect, vi } from "vitest";
import { createRoot } from "react-dom/client";
import { ExpandingAction } from "./AccountTiles";
import { useDisableButtonFocus } from "@/features/navigation/hooks/useDisableButtonFocus";

// @ts-expect-error - act support flag in vitest browserless DOM environment
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const labels = {
  label: "Sign out of other devices",
  confirmLabel: "Sign out 13 more",
};

async function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  await act(async () => root.render(node));
  const button = host.querySelector("button")!;
  const click = () =>
    act(async () => {
      button.click();
    });
  return { host, root, button, click };
}

describe("ExpandingAction", () => {
  it("arms on the first click and confirms on the second", async () => {
    const onConfirm = vi.fn();
    const { root, button, click } = await mount(
      <ExpandingAction icon={<i />} {...labels} onConfirm={onConfirm} />,
    );

    await act(async () => {
      button.dispatchEvent(new PointerEvent("pointerover", { bubbles: false }));
    });
    await click();
    const armed = [
      onConfirm.mock.calls.length,
      button.getAttribute("aria-label"),
    ];
    await click();
    expect([...armed, onConfirm.mock.calls.length]).toEqual([
      0,
      "Sign out 13 more",
      1,
    ]);
    await act(async () => root.unmount());
  });

  it("confirms while the app blurs every button that takes focus", async () => {
    const onConfirm = vi.fn();
    function InAppFrame() {
      useDisableButtonFocus();
      return <ExpandingAction icon={<i />} {...labels} onConfirm={onConfirm} />;
    }

    const { host, root, button, click } = await mount(<InAppFrame />);
    const press = async () => {
      await act(async () => button.focus());
      await click();
    };
    await press();
    await press();
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
    host.remove();
  });
});
