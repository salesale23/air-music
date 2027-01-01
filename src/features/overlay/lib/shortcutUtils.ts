/**
 * Cyrillic to English QWERTY keyboard layout mapping.
 * Used as a fallback when KeyboardEvent.code is unavailable or generic.
 */
export const CYRILLIC_TO_QWERTY_MAP: Record<string, string> = {
  // Russian standard JCUKEN
  й: "Q",
  ц: "W",
  у: "E",
  к: "R",
  е: "T",
  н: "Y",
  г: "U",
  ш: "I",
  щ: "O",
  з: "P",
  х: "[",
  ъ: "]",
  ф: "A",
  ы: "S",
  в: "D",
  а: "F",
  п: "G",
  р: "H",
  о: "J",
  л: "K",
  д: "L",
  ж: ";",
  э: "'",
  я: "Z",
  ч: "X",
  с: "C",
  м: "V",
  и: "B",
  т: "N",
  ь: "M",
  б: ",",
  ю: ".",
  ё: "`",
  // Ukrainian additions
  і: "S",
  ї: "]",
  є: "'",
  ґ: "\\",
};

/** code -> Electron accelerator key for named and punctuation keys */
const CODE_KEYS: Record<string, string> = {
  Space: "Space",
  Tab: "Tab",
  Enter: "Return",
  NumpadEnter: "Return",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  BracketLeft: "[",
  BracketRight: "]",
  Semicolon: ";",
  Quote: "'",
  Backquote: "`",
  Comma: ",",
  Period: ".",
  Slash: "/",
  Backslash: "\\",
  Minus: "-",
  NumpadSubtract: "-",
  Equal: "=",
  NumpadAdd: "Plus",
};

/** key name (e.key) -> Electron accelerator key, for environments without a usable code */
const NAMED_KEY_FALLBACK: Record<string, string> = {
  ArrowUp: "Up",
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  Enter: "Return",
  Tab: "Tab",
  Backspace: "Backspace",
  Delete: "Delete",
  Insert: "Insert",
  Home: "Home",
  End: "End",
  PageUp: "PageUp",
  PageDown: "PageDown",
};

function own(table: Record<string, string>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(table, key);
}

/**
 * Maps a KeyboardEvent to a canonical English key suitable for Electron globalShortcut accelerators.
 * Uses event.code first to ensure layout-independent physical key detection,
 * with fallbacks for non-standard environments.
 */
export function getEnglishKeyFromEvent(e: KeyboardEvent): string | null {
  const { code, key } = e;

  // 1. Primary: map by physical key position via event.code (always QWERTY layout)
  if (code.startsWith("Key") && code.length === 4) {
    return code.slice(3).toUpperCase();
  }
  if (code.startsWith("Digit") && code.length === 6) {
    return code.slice(5);
  }
  if (/^F\d{1,2}$/i.test(code)) {
    return code.toUpperCase();
  }
  if (code.startsWith("Numpad") && /^\d$/.test(code.slice(6))) {
    return code.slice(6);
  }
  if (own(CODE_KEYS, code)) {
    return CODE_KEYS[code]!;
  }

  if (own(NAMED_KEY_FALLBACK, key)) {
    return NAMED_KEY_FALLBACK[key]!;
  }

  // 2. Fallback: check Cyrillic characters to map them to QWERTY
  const lowerKey = key.toLowerCase();
  if (own(CYRILLIC_TO_QWERTY_MAP, lowerKey)) {
    return CYRILLIC_TO_QWERTY_MAP[lowerKey]!;
  }

  // 3. Fallback: standard ASCII character
  if (/^[a-zA-Z0-9]$/.test(key)) {
    return key.toUpperCase();
  }
  if (key === " ") return "Space";
  if (key === "+") return "Plus";

  return null;
}

/** accelerator modifier words -> canonical modifier name */
const MODIFIER_ALIASES: Record<string, string> = {
  control: "Control",
  ctrl: "Control",
  commandorcontrol: "Control",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  command: "Command",
  cmd: "Command",
  meta: "Command",
  super: "Command",
};

/** the non-modifier part of a shortcut as its canonical accelerator key */
function canonicalMainKey(part: string): string {
  const lower = part.toLowerCase();
  if (own(CYRILLIC_TO_QWERTY_MAP, lower)) {
    return CYRILLIC_TO_QWERTY_MAP[lower]!;
  }
  if (lower === "space") return "Space";
  if (lower === "plus" || lower === "+") return "Plus";
  if (/^f\d{1,2}$/i.test(part)) return part.toUpperCase();
  if (part.length === 1 && /^[a-zA-Z0-9]$/.test(part))
    return part.toUpperCase();
  return part.toUpperCase();
}

/**
 * Normalizes any shortcut string to ensure only canonical English keys and Electron modifiers.
 * Converts any Cyrillic or non-English characters to English QWERTY equivalents.
 */
export function normalizeShortcutToEnglish(shortcut: string): string {
  if (!shortcut || typeof shortcut !== "string") return "";

  const modifiers: string[] = [];
  let mainKey = "";

  for (const part of splitShortcutParts(shortcut)) {
    const lower = part.toLowerCase();
    if (own(MODIFIER_ALIASES, lower)) {
      const modifier = MODIFIER_ALIASES[lower]!;
      if (!modifiers.includes(modifier)) modifiers.push(modifier);
    } else {
      // a later non-modifier part replaces an earlier one
      mainKey = canonicalMainKey(part);
    }
  }

  if (mainKey) {
    modifiers.push(mainKey);
  }
  return modifiers.join("+");
}

export interface KeyCapDisplay {
  label: string;
  symbol?: string;
  isModifier: boolean;
}

interface KeyCapSpec {
  /** label on non-Apple platforms (and on Apple when no mac label is given) */
  pc: string;
  mac?: string;
  symbol?: string;
  macSymbol?: string;
  isModifier: boolean;
}

const KEY_CAP_SPECS: Record<string, KeyCapSpec> = {
  control: { pc: "Ctrl", mac: "Control", symbol: "⌃", isModifier: true },
  ctrl: { pc: "Ctrl", mac: "Control", symbol: "⌃", isModifier: true },
  commandorcontrol: {
    pc: "Ctrl",
    mac: "Control",
    symbol: "⌃",
    isModifier: true,
  },
  alt: { pc: "Alt", mac: "Option", symbol: "⌥", isModifier: true },
  option: { pc: "Alt", mac: "Option", symbol: "⌥", isModifier: true },
  shift: { pc: "Shift", symbol: "⇧", isModifier: true },
  command: {
    pc: "Win",
    mac: "Cmd",
    symbol: "⊞",
    macSymbol: "⌘",
    isModifier: true,
  },
  cmd: { pc: "Win", mac: "Cmd", symbol: "⊞", macSymbol: "⌘", isModifier: true },
  meta: {
    pc: "Win",
    mac: "Cmd",
    symbol: "⊞",
    macSymbol: "⌘",
    isModifier: true,
  },
  return: { pc: "Enter", symbol: "↵", isModifier: false },
  enter: { pc: "Enter", symbol: "↵", isModifier: false },
  space: { pc: "Space", symbol: "␣", isModifier: false },
  plus: { pc: "+", isModifier: false },
};

const APPLE_PLATFORM = /Mac|iPod|iPhone|iPad/;

function onApplePlatform(): boolean {
  return (
    typeof navigator !== "undefined" && APPLE_PLATFORM.test(navigator.platform)
  );
}

/**
 * Returns formatted labels and symbols for pretty keycap rendering.
 */
export function getKeyDisplay(part: string): KeyCapDisplay {
  const lower = part.toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(KEY_CAP_SPECS, lower)) {
    return { label: part.toUpperCase(), isModifier: false };
  }
  const spec = KEY_CAP_SPECS[lower]!;
  const apple = onApplePlatform();
  const symbol = apple ? (spec.macSymbol ?? spec.symbol) : spec.symbol;
  return {
    label: apple ? (spec.mac ?? spec.pc) : spec.pc,
    ...(symbol ? { symbol } : {}),
    isModifier: spec.isModifier,
  };
}

/**
 * Splits an accelerator string into its component keys.
 */
export function splitShortcutParts(shortcut: string): string[] {
  if (!shortcut) return [];
  return shortcut
    .split("+")
    .map((p) => p.trim())
    .filter(Boolean);
}
