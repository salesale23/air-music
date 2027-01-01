import { afterEach, describe, expect, it } from "vitest";
import {
  hasBlockingModifier,
  isBlockingOverlayOpen,
  isKeyHandledByFocusedControl,
  isTypingTarget,
} from "./shortcutGuards";

afterEach(() => {
  document.body.innerHTML = "";
});

const ROLE_ATTR = "role";
const HREF_ATTR = "href";

function makeElement(
  tag: string,
  attributes: Record<string, string> = {},
): HTMLElement {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    node.setAttribute(key, value);
  }
  return node;
}

function makeRoleElement(role: string, tag = "div"): HTMLElement {
  return makeElement(tag, { [ROLE_ATTR]: role });
}

function attachToBody(node: HTMLElement): HTMLElement {
  document.body.appendChild(node);
  return node;
}

interface ModifierKeys {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

function modifierState(pressed: Partial<ModifierKeys>): ModifierKeys {
  return { ctrlKey: false, metaKey: false, altKey: false, ...pressed };
}

function yieldsToControl(key: string, target: EventTarget | null): boolean {
  return isKeyHandledByFocusedControl(target, key);
}

describe("isTypingTarget", () => {
  it("treats input, textarea and select as typing targets", () => {
    for (const tag of ["input", "textarea", "select"]) {
      expect(isTypingTarget(document.createElement(tag))).toBe(true);
    }
  });

  it("treats a contentEditable element as a typing target", () => {
    const editable = makeElement("div");
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(isTypingTarget(editable)).toBe(true);
  });

  it("does not treat a plain div or button as a typing target", () => {
    expect(isTypingTarget(makeElement("div"))).toBe(false);
    expect(isTypingTarget(makeElement("button"))).toBe(false);
  });

  it("returns false for null or non-element targets", () => {
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget({} as EventTarget)).toBe(false);
  });
});

describe("hasBlockingModifier", () => {
  it("flags ctrl, meta and alt", () => {
    const withCtrl = hasBlockingModifier(modifierState({ ctrlKey: true }));
    const withMeta = hasBlockingModifier(modifierState({ metaKey: true }));
    const withAlt = hasBlockingModifier(modifierState({ altKey: true }));
    expect(withCtrl).toBe(true);
    expect(withMeta).toBe(true);
    expect(withAlt).toBe(true);
  });

  it("is false with no modifiers (shift alone is not blocking)", () => {
    expect(hasBlockingModifier(modifierState({}))).toBe(false);
  });
});

describe("isBlockingOverlayOpen", () => {
  it("is false when nothing is mounted", () => {
    expect(isBlockingOverlayOpen()).toBe(false);
  });

  it("is true when a dialog container is present", () => {
    attachToBody(makeElement("div", { "data-dialog-container": "true" }));
    expect(isBlockingOverlayOpen()).toBe(true);
  });

  it("is true when a dropdown menu is present", () => {
    attachToBody(makeElement("div", { "data-dropdown-menu": "true" }));
    expect(isBlockingOverlayOpen()).toBe(true);
  });
});

describe("isKeyHandledByFocusedControl", () => {
  it("Space never yields to a focused button, link or role=button — Space always drives global Play/Pause", () => {
    const link = makeElement("a", { [HREF_ATTR]: "#" });
    const pressable = makeRoleElement("button");
    expect(yieldsToControl("Space", makeElement("button"))).toBe(false);
    expect(yieldsToControl("Space", link)).toBe(false);
    expect(yieldsToControl("Space", pressable)).toBe(false);
  });

  it("Space still yields to non-button widgets like a switch or a tab", () => {
    expect(yieldsToControl("Space", makeRoleElement("switch"))).toBe(true);
  });

  it("Space does not yield to a plain div with no interactive role", () => {
    expect(yieldsToControl("Space", makeElement("div"))).toBe(false);
  });

  it("arrow keys yield to a slider, a range input, and a select", () => {
    const slider = makeRoleElement("slider");
    for (const key of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      expect(yieldsToControl(key, slider)).toBe(true);
    }

    const range = document.createElement("input");
    range.type = "range";
    expect(yieldsToControl("ArrowUp", range)).toBe(true);
    expect(yieldsToControl("ArrowDown", document.createElement("select"))).toBe(
      true,
    );
  });

  it("arrow keys do not yield to an unrelated focused element", () => {
    expect(yieldsToControl("ArrowUp", makeElement("div"))).toBe(false);
  });

  it("returns false for keys it doesn't know about (e.g. KeyF)", () => {
    expect(yieldsToControl("KeyF", makeElement("button"))).toBe(false);
  });

  it("returns false for non-element targets", () => {
    expect(yieldsToControl("Space", null)).toBe(false);
  });
});
