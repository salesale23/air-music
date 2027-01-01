import React, { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { useDisableButtonFocus as useHook } from "./useDisableButtonFocus";

const EMPTY = "";
const BTN = "button";
const DIV = "div";
const INPUT = "input";
const ROLE = "role";

const SUITE = "useDisableButtonFocus";
const T_NATIVE = "blurs a native <button> the moment it gains focus";
const T_ROLE = 'blurs a role="button" element the moment it gains focus';
const T_INPUT = "leaves an unrelated focusable element (e.g. an input) focused";

function Harness() {
  useHook();
  return null;
}

let host: HTMLDivElement | null = null;
let view: Root | null = null;

function append(tag: string) {
  const el = document.createElement(tag);
  document.body.appendChild(el);
  return el as HTMLElement;
}

function mountHook() {
  host = document.createElement(DIV);
  document.body.appendChild(host);
  view = createRoot(host);
  act(() => {
    view!.render(<Harness />);
  });
}

describe(SUITE, () => {
  afterEach(() => {
    if (view && host) {
      act(() => view!.unmount());
      document.body.removeChild(host);
    }
    view = null;
    host = null;
    document.body.innerHTML = EMPTY;
  });

  it(T_NATIVE, () => {
    mountHook();
    const btn = append(BTN);
    act(() => btn.focus());
    expect(document.activeElement).not.toBe(btn);
  });

  it(T_ROLE, () => {
    mountHook();
    const el = append(DIV);
    el.setAttribute(ROLE, BTN);
    el.tabIndex = 0;
    act(() => el.focus());
    expect(document.activeElement).not.toBe(el);
  });

  it(T_INPUT, () => {
    mountHook();
    const field = append(INPUT);
    act(() => field.focus());
    expect(document.activeElement).toBe(field);
  });
});
