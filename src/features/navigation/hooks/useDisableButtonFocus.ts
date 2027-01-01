import { useEffect } from "react";

function isButtonLike(target: EventTarget | null): target is HTMLElement {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "BUTTON" || target.getAttribute("role") === "button"
  );
}

export function useDisableButtonFocus(): void {
  useEffect(() => {
    const releaseFocus = (event: FocusEvent) => {
      if (isButtonLike(event.target)) event.target.blur();
    };

    document.addEventListener("focusin", releaseFocus);
    return () => document.removeEventListener("focusin", releaseFocus);
  }, []);
}
