import { describe, it, expect } from "vitest";
import {
  matchesShortcut,
  hasModifier,
  formatAcceleratorForDisplay,
  getAcceleratorKeycaps,
} from "./shortcutMatching";

interface KeyEventInit {
  code?: string;
  key?: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  metaKey?: boolean;
}

function fakeKeyEvent(init: KeyEventInit): KeyboardEvent {
  const event = {
    code: init.code ?? "",
    key: init.key ?? "",
    ctrlKey: Boolean(init.ctrlKey),
    altKey: Boolean(init.altKey),
    shiftKey: Boolean(init.shiftKey),
    metaKey: Boolean(init.metaKey),
  };
  return event as unknown as KeyboardEvent;
}

function matches(key: KeyEventInit, shortcut: string): boolean {
  return matchesShortcut(fakeKeyEvent(key), shortcut);
}

describe("shortcutMatching", () => {
  describe("events without a physical key code", () => {
    it("still matches Ctrl+Shift+Arrow when code is empty", () => {
      const arrows: Array<[string, string]> = [
        ["ArrowUp", "Up"],
        ["ArrowDown", "Down"],
        ["ArrowLeft", "Left"],
        ["ArrowRight", "Right"],
      ];
      for (const [key, name] of arrows) {
        expect(
          matches(
            { key, ctrlKey: true, shiftKey: true },
            `Control+Shift+${name}`,
          ),
        ).toBe(true);
      }
    });

    it("still matches Ctrl+Shift+Space when code is empty", () => {
      expect(
        matches(
          { key: " ", ctrlKey: true, shiftKey: true },
          "Control+Shift+Space",
        ),
      ).toBe(true);
    });
  });

  describe("matchesShortcut with 1-button shortcuts", () => {
    it("matches Space", () => {
      expect(matches({ code: "Space", key: " " }, "Space")).toBe(true);
    });

    it("rejects Space if modifier is held (e.g. Ctrl+Space)", () => {
      expect(matches({ code: "Space", key: " ", ctrlKey: true }, "Space")).toBe(
        false,
      );
    });

    it("matches letter key M", () => {
      expect(matches({ code: "KeyM", key: "m" }, "M")).toBe(true);
    });

    it("matches ArrowLeft and ArrowRight", () => {
      expect(matches({ code: "ArrowLeft", key: "ArrowLeft" }, "Left")).toBe(
        true,
      );
      expect(matches({ code: "ArrowRight", key: "ArrowRight" }, "Right")).toBe(
        true,
      );
    });

    it("matches bracket keys [ and ]", () => {
      expect(matches({ code: "BracketLeft", key: "[" }, "[")).toBe(true);
      expect(matches({ code: "BracketRight", key: "]" }, "]")).toBe(true);
    });

    it("matches Slash /", () => {
      expect(matches({ code: "Slash", key: "/" }, "/")).toBe(true);
    });
  });

  describe("matchesShortcut with 2-button shortcuts", () => {
    it("matches Control+Right", () => {
      const press: KeyEventInit = {
        code: "ArrowRight",
        key: "ArrowRight",
        ctrlKey: true,
      };
      expect(matches(press, "Control+Right")).toBe(true);
      expect(matches(press, "Ctrl+Right")).toBe(true);
    });

    it("rejects Control+Right if Shift is also held (Control+Shift+Right)", () => {
      const press: KeyEventInit = {
        code: "ArrowRight",
        key: "ArrowRight",
        ctrlKey: true,
        shiftKey: true,
      };
      expect(matches(press, "Control+Right")).toBe(false);
    });

    it("matches Alt+L", () => {
      expect(matches({ code: "KeyL", key: "l", altKey: true }, "Alt+L")).toBe(
        true,
      );
    });
  });

  describe("matchesShortcut with 3-button shortcuts", () => {
    it("matches Alt+Shift+O", () => {
      const press: KeyEventInit = {
        code: "KeyO",
        key: "o",
        altKey: true,
        shiftKey: true,
      };
      expect(matches(press, "Alt+Shift+O")).toBe(true);
    });

    it("matches Alt+Shift+L", () => {
      const press: KeyEventInit = {
        code: "KeyL",
        key: "l",
        altKey: true,
        shiftKey: true,
      };
      expect(matches(press, "Alt+Shift+L")).toBe(true);
    });
  });

  describe("Cyrillic layout remapping", () => {
    it("matches Alt+Shift+L when Russian layout key 'д' is pressed", () => {
      const press: KeyEventInit = {
        code: "KeyL",
        key: "д",
        altKey: true,
        shiftKey: true,
      };
      expect(matches(press, "Alt+Shift+L")).toBe(true);
    });

    it("falls back to Cyrillic char if code is empty", () => {
      const press: KeyEventInit = {
        code: "",
        key: "д",
        altKey: true,
        shiftKey: true,
      };
      expect(matches(press, "Alt+Shift+L")).toBe(true);
    });
  });

  describe("hasModifier", () => {
    it("returns false for single keys", () => {
      const singles = ["Space", "L", "Left"];
      expect(singles.map(hasModifier)).toEqual([false, false, false]);
    });

    it("returns true for combos with modifiers", () => {
      const combos = ["Control+Right", "Ctrl+L", "Alt+Shift+O", "Alt+Shift+L"];
      expect(combos.map(hasModifier)).toEqual([true, true, true, true]);
    });
  });

  describe("formatAcceleratorForDisplay", () => {
    it("formats accelerators cleanly", () => {
      expect(formatAcceleratorForDisplay("Control+Right")).toBe("Ctrl + Right");
      expect(formatAcceleratorForDisplay("Alt+Shift+O")).toBe(
        "Alt + Shift + O",
      );
      expect(formatAcceleratorForDisplay("Space")).toBe("Space");
      expect(formatAcceleratorForDisplay("")).toBe("None");
    });
  });

  describe("getAcceleratorKeycaps", () => {
    it("formats arrow keys as clean unified text", () => {
      expect(getAcceleratorKeycaps("Control+Right")).toEqual(["Ctrl", "Right"]);
      expect(getAcceleratorKeycaps("Control+Left")).toEqual(["Ctrl", "Left"]);
      expect(getAcceleratorKeycaps("Up")).toEqual(["Up"]);
      expect(getAcceleratorKeycaps("Down")).toEqual(["Down"]);
    });

    it("formats modifiers and special keys", () => {
      expect(getAcceleratorKeycaps("Alt+Shift+L")).toEqual([
        "Alt",
        "Shift",
        "L",
      ]);
      expect(getAcceleratorKeycaps("Space")).toEqual(["Space"]);
      expect(getAcceleratorKeycaps("")).toEqual(["None"]);
    });
  });
});
