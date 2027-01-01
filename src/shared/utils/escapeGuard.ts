// While something is waiting for raw key input (e.g. a shortcut recorder),
// Escape must cancel that input instead of closing the dialog behind it.
// Dialogs register their Escape listener on window before the recorder does,
// so they would otherwise win; they check this guard and stand down.
const heldGuards = new Set<object>();

export function acquireEscapeGuard(): () => void {
  const token = {};
  heldGuards.add(token);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    heldGuards.delete(token);
  };
}

export function isEscapeGuarded(): boolean {
  return heldGuards.size > 0;
}