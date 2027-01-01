import {
  getEnglishKeyFromEvent,
  normalizeShortcutToEnglish,
  splitShortcutParts,
  getKeyDisplay,
} from "@/features/overlay/lib/shortcutUtils";

export {
  getEnglishKeyFromEvent,
  normalizeShortcutToEnglish,
  splitShortcutParts,
  getKeyDisplay,
};

const MODIFIER_WORDS = new Set([
  "control",
  "ctrl",
  "alt",
  "option",
  "shift",
  "command",
  "cmd",
  "meta",
]);

const MODIFIER_EVENT_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

const CTRL_WORDS = new Set(["control", "ctrl", "commandorcontrol"]);
const META_WORDS = new Set(["command", "cmd", "meta", "super"]);
const ALT_WORDS = new Set(["alt", "option"]);

const ARROW_LABELS: Record<string, string> = {
  right: "Right",
  arrowright: "Right",
  left: "Left",
  arrowleft: "Left",
  up: "Up",
  arrowup: "Up",
  down: "Down",
  arrowdown: "Down",
};

interface ModifierState {
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

const MODIFIER_ORDER: Array<[keyof ModifierState, string]> = [
  ["ctrlKey", "Control"],
  ["altKey", "Alt"],
  ["shiftKey", "Shift"],
  ["metaKey", "Command"],
];

/** Modifiers in canonical accelerator order (Control, Alt, Shift, Command). */
function heldModifierNames(e: ModifierState): string[] {
  return MODIFIER_ORDER.filter(([flag]) => e[flag]).map(([, name]) => name);
}

/**
 * Checks if a shortcut string contains at least one modifier key.
 */
export function hasModifier(shortcut: string): boolean {
  if (!shortcut) return false;
  const parts = splitShortcutParts(shortcut);
  return parts.some((part) => MODIFIER_WORDS.has(part.toLowerCase()));
}

/**
 * Converts a KeyboardEvent into a canonical English accelerator string.
 * Returns null if only a modifier key is pressed or key is unsupported.
 */
export function getEventAccelerator(e: KeyboardEvent): string | null {
  if (MODIFIER_EVENT_KEYS.has(e.key)) return null;

  const mainKey = getEnglishKeyFromEvent(e);
  if (!mainKey) return null;

  const combo = [...heldModifierNames(e), mainKey];
  return normalizeShortcutToEnglish(combo.join("+"));
}

/**
 * Checks whether an incoming KeyboardEvent matches the target shortcut.
 * Ensures layout independence (Cyrillic to English QWERTY remapping)
 * and strict modifier matching.
 */
export function matchesShortcut(
  e: KeyboardEvent,
  targetShortcut: string,
): boolean {
  if (!targetShortcut) return false;

  const wanted = normalizeShortcutToEnglish(targetShortcut);
  if (!wanted) return false;

  const pressed = getEventAccelerator(e);
  if (!pressed) return false;

  return pressed.toLowerCase() === wanted.toLowerCase();
}

export function isMacPlatform(): boolean {
  const bridgePlatform =
    typeof window !== "undefined" ? window.airElectron?.platform : undefined;
  if (bridgePlatform) return bridgePlatform === "darwin";
  if (typeof navigator === "undefined") return false;
  const platform = navigator.platform || "";
  const userAgent = navigator.userAgent || "";
  const applePlatform = /mac|iphone|ipad|ipod/i.test(platform);
  return applePlatform || /mac/i.test(userAgent);
}

function labelForPart(
  lowerPart: string,
  isMac: boolean,
  altLabel: string,
): string | null {
  if (CTRL_WORDS.has(lowerPart)) return "Ctrl";
  if (META_WORDS.has(lowerPart)) return isMac ? "⌘" : "Win";
  if (ALT_WORDS.has(lowerPart)) return altLabel;
  if (lowerPart === "shift") return isMac ? "⇧" : "Shift";
  if (lowerPart === "space") return "Space";
  return null;
}

/** Labels of the modifier keys held during a keyboard event, for the recording chip. */
export function heldModifierLabels(
  e: Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey">,
  labels: { alt: string; meta: string },
): string[] {
  const chips: string[] = [];
  if (e.ctrlKey) chips.push("Ctrl");
  if (e.altKey) chips.push(labels.alt);
  if (e.shiftKey) chips.push("Shift");
  if (e.metaKey) chips.push(labels.meta);
  return chips;
}

/** Accelerator for a shortcut recorded from a keydown: modifiers in canonical order, then the key. */
export function acceleratorFromKeyEvent(
  e: Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey">,
  englishKey: string,
): string {
  const parts = heldModifierNames(e);
  parts.push(englishKey);
  return parts.join("+");
}

/**
 * Pretty-formats an accelerator string for UI rendering.
 */
export function formatAcceleratorForDisplay(accelerator: string): string {
  if (!accelerator) return "None";
  const mac = isMacPlatform();
  const altLabel = mac ? "Opt" : "Alt";
  const parts = splitShortcutParts(accelerator);
  const labels = parts.map((part) => {
    const lower = part.toLowerCase();
    return labelForPart(lower, mac, altLabel) ?? part;
  });
  return labels.join(" + ");
}

/**
 * Splits an accelerator string into individual styled keycap labels (e.g. ["Shift", "Ctrl", "L"]).
 */
export function getAcceleratorKeycaps(accelerator: string): string[] {
  if (!accelerator) return ["None"];
  const mac = isMacPlatform();
  const altLabel = mac ? "⌥" : "Alt";
  const parts = splitShortcutParts(accelerator);
  const result: string[] = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    const label = labelForPart(lower, mac, altLabel);
    result.push(label ?? ARROW_LABELS[lower] ?? part);
  }
  return result;
}
