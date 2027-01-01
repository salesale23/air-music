const TEXT_ENTRY_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

const SPACE_CONSUMING_ROLES = new Set([
  "switch",
  "checkbox",
  "radio",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "tab",
  "option",
]);

const ARROW_CONSUMING_ROLES = new Set([
  "slider",
  "spinbutton",
  "listbox",
  "combobox",
  "option",
  "menu",
  "menuitem",
  "tablist",
  "tab",
]);

const ARROW_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);

const OVERLAY_SELECTOR = "[data-dialog-container], [data-dropdown-menu]";

function isElement(target: EventTarget | null): target is HTMLElement {
  return target instanceof HTMLElement;
}

function isRangeInput(target: HTMLElement): boolean {
  return (
    target.tagName === "INPUT" && (target as HTMLInputElement).type === "range"
  );
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!isElement(target)) return false;
  return target.isContentEditable || TEXT_ENTRY_TAGS.has(target.tagName);
}

export function hasBlockingModifier(
  event: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "altKey">,
): boolean {
  return Boolean(event.ctrlKey || event.metaKey || event.altKey);
}

export function isBlockingOverlayOpen(): boolean {
  return document.querySelector(OVERLAY_SELECTOR) !== null;
}

export function isKeyHandledByFocusedControl(
  target: EventTarget | null,
  code: string,
): boolean {
  if (!isElement(target)) return false;
  const role = target.getAttribute("role");

  if (code === "Space") {
    if (target.tagName === "SELECT") return true;
    return role !== null && SPACE_CONSUMING_ROLES.has(role);
  }

  if (!ARROW_KEYS.has(code)) return false;
  if (target.tagName === "SELECT" || isRangeInput(target)) return true;
  return role !== null && ARROW_CONSUMING_ROLES.has(role);
}
