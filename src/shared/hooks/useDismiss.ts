import { useEffect, useRef, type RefObject } from "react";

/**
 * Dismiss a popover when a pointer goes down outside the given elements, or
 * when Escape is pressed. A ref that is not attached yet counts as inside, so
 * a half-mounted popover never closes on the click that opened it.
 */
export function useDismiss(
  open: boolean,
  onDismiss: () => void,
  ...refs: RefObject<HTMLElement | null>[]
): void {
  const refsRef = useRef(refs);
  refsRef.current = refs;

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      const inside = refsRef.current.some(
        (ref) => !ref.current || ref.current.contains(target),
      );
      if (!inside) onDismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onDismiss]);
}
