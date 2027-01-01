import { useEffect, useRef } from "react";
import { TOAST_PERSISTENT, useToast } from "./Toast";
import type { ToastAction } from "./Toast";

/**
 * One persistent card in the toast deck, built from a single list entry.
 * `onDismiss` fires when the user closes the card through the deck itself;
 * cards dropped because their entry left the list are dismissed silently.
 */
export interface DeckCard {
  message: string;
  description?: string;
  icon?: React.ReactNode;
  action?: ToastAction;
  onActivate?: () => void;
  onDismiss?: () => void;
}

export interface DeckOptions<T> {
  /** Entry identity; defaults to the entry's `id` field. */
  idOf?: (entry: T) => string;
  /** While true, nothing is synced into the deck (related state still loading). */
  hold?: boolean;
}

function defaultId(entry: unknown): string {
  if (entry && typeof entry === "object" && "id" in entry) {
    return String((entry as { id: unknown }).id ?? "");
  }
  return String(entry ?? "");
}

/** closes the cards whose entries have left the list since the last sync */
function dismissGone(
  shown: Set<string>,
  wanted: Set<string>,
  dismiss: (id: string) => void,
): void {
  for (const id of Array.from(shown)) {
    if (wanted.has(id)) continue;
    dismiss(id);
    shown.delete(id);
  }
}

/**
 * Mirrors `entries` into the toast deck as persistent cards under
 * `namespace:<id>` ids. Cards are presented oldest-first so the newest
 * entry ends up on top of the deck. Re-running with the same ids refreshes
 * each card in place; entries that disappear have their cards dismissed.
 */
export function useDeckToasts<T>(
  namespace: string,
  entries: readonly T[],
  build: (entry: T) => DeckCard,
  options?: DeckOptions<T>,
): void {
  const { toast, dismiss } = useToast();
  const shown = useRef(new Set<string>());
  const idOf = options?.idOf ?? defaultId;
  const hold = options?.hold ?? false;

  useEffect(() => {
    if (hold) return;
    const prefix = namespace + ":";
    const cardId = (entry: T) => prefix + idOf(entry);
    const wanted = new Set(entries.map(cardId));

    dismissGone(shown.current, wanted, dismiss);

    // newest entry last in the list, so walk backwards to stack the newest on top
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      const card = build(entry);
      const id = cardId(entry);
      toast(card.message, {
        id,
        duration: TOAST_PERSISTENT,
        icon: card.icon,
        description: card.description,
        action: card.action,
        onClick: card.onActivate,
        onDismiss: card.onDismiss,
      });
      shown.current.add(id);
    }
  }, [namespace, entries, build, hold, toast, dismiss, idOf]);
}
