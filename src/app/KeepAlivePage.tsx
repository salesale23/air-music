import { useLayoutEffect, useRef, type ReactNode } from "react";

// Scroll capture options, event name and wrapper class for kept-alive pages.
const SCROLL_EVENT = "scroll";
const KEPT_PAGE_CLASS = "page-transition-kept";
const CAPTURE_OPTIONS: AddEventListenerOptions = {
  capture: true,
  passive: true,
};
const REMOVE_OPTIONS: EventListenerOptions = { capture: true };

export default function KeepAlivePage({
  children,
  active = true,
}: {
  children: ReactNode;
  /** true while this page is the route on screen; becoming active replays the entrance */
  active?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollTopsRef = useRef(new Map<Element, number>());

  // Activity keeps the page mounted (display: none), so the CSS entrance would
  // only ever play the first time. Restart it whenever the tab becomes active
  // again, matching the entrance the other routes get on mount. Low quality
  // mode still wins: its `animation: none !important` overrides this.
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !active) return;
    root.style.animation = "none";
    void root.offsetWidth;
    root.style.animation = "";
  }, [active]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scrollTops = scrollTopsRef.current;
    for (const [element, top] of scrollTops) {
      if (root.contains(element)) {
        element.scrollTop = top;
      } else {
        scrollTops.delete(element);
      }
    }
    const remember = (event: Event) => {
      const target = event.target;
      if (target instanceof Element) {
        scrollTops.set(target, target.scrollTop);
      }
    };
    root.addEventListener(SCROLL_EVENT, remember, CAPTURE_OPTIONS);
    return () => {
      root.removeEventListener(SCROLL_EVENT, remember, REMOVE_OPTIONS);
    };
  }, []);

  return (
    <div ref={rootRef} data-keep-alive className={KEPT_PAGE_CLASS}>
      {children}
    </div>
  );
}
