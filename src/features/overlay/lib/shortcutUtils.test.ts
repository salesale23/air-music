import { describe, it, expect } from "vitest";
import {
  getEnglishKeyFromEvent,
  normalizeShortcutToEnglish,
  getKeyDisplay,
  splitShortcutParts,
} from "./shortcutUtils";

const keyOf = (code: string, key: string) =>
  getEnglishKeyFromEvent({ code, key } as KeyboardEvent);

describe("shortcutUtils", () => {
  describe("getEnglishKeyFromEvent", () => {
    it("maps physical keys via code even when Russian layout is active", () => {
      // User pressed 'O' key with Russian layout active (producing 'щ')
      const event = {
        code: "KeyO",
        key: "щ",
        ctrlKey: false,
        altKey: true,
        shiftKey: true,
        metaKey: false,
      } as unknown as KeyboardEvent;

      expect(getEnglishKeyFromEvent(event)).toBe("O");
    });

    it("maps other letters via physical code", () => {
      const pairs: Array<[string, string, string]> = [
        ["KeyA", "ф", "A"],
        ["KeyS", "ы", "S"],
        ["KeyD", "в", "D"],
        ["KeyZ", "я", "Z"],
      ];
      for (const [code, key, expected] of pairs) {
        expect(keyOf(code, key)).toBe(expected);
      }
    });

    it("falls back to Cyrillic mapping if code is missing", () => {
      const pairs: Array<[string, string]> = [
        ["щ", "O"],
        ["Щ", "O"],
        ["ф", "A"],
        ["і", "S"],
      ];
      for (const [key, expected] of pairs) {
        expect(keyOf("", key)).toBe(expected);
      }
    });

    it("maps numbers and function keys correctly", () => {
      expect(keyOf("Digit1", "1")).toBe("1");
      expect(keyOf("F5", "F5")).toBe("F5");
      expect(keyOf("F12", "F12")).toBe("F12");
    });

    it("maps Space and special keys correctly", () => {
      expect(keyOf("Space", " ")).toBe("Space");
      expect(keyOf("Equal", "=")).toBe("=");
    });
  });

  describe("normalizeShortcutToEnglish", () => {
    it("normalizes Russian shortcut to canonical English accelerator", () => {
      const pairs: Array<[string, string]> = [
        ["Alt+Shift+Щ", "Alt+Shift+O"],
        ["Ctrl+Shift+ф", "Control+Shift+A"],
        ["Alt+Shift+і", "Alt+Shift+S"],
      ];
      for (const [input, expected] of pairs) {
        expect(normalizeShortcutToEnglish(input)).toBe(expected);
      }
    });

    it("normalizes modifier variations", () => {
      expect(normalizeShortcutToEnglish("Ctrl+Alt+O")).toBe("Control+Alt+O");
      expect(normalizeShortcutToEnglish("Cmd+Shift+K")).toBe("Command+Shift+K");
    });

    it("leaves standard English shortcuts untouched", () => {
      expect(normalizeShortcutToEnglish("Alt+Shift+O")).toBe("Alt+Shift+O");
      expect(normalizeShortcutToEnglish("Control+Alt+Space")).toBe(
        "Control+Alt+Space",
      );
    });
  });

  describe("getKeyDisplay & splitShortcutParts", () => {
    it("splits accelerator string properly", () => {
      expect(splitShortcutParts("Alt+Shift+O")).toEqual(["Alt", "Shift", "O"]);
      expect(splitShortcutParts("Control+Alt+Space")).toEqual([
        "Control",
        "Alt",
        "Space",
      ]);
    });

    it("provides symbols and labels for keycaps", () => {
      const alt = getKeyDisplay("Alt");
      expect(alt.label).toBe("Alt");
      expect(alt.symbol).toBe("⌥");

      const shift = getKeyDisplay("Shift");
      expect(shift.label).toBe("Shift");
      expect(shift.symbol).toBe("⇧");

      const letter = getKeyDisplay("O");
      expect(letter.label).toBe("O");
      expect(letter.isModifier).toBe(false);
    });
  });
});
