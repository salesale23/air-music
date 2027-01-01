import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { CursorFloat, FloatArrow } from "./CursorFloat";

interface TooltipTargetData {
  text: string;
}

interface ActiveTooltip extends TooltipTargetData {
  // one per show, so a text change on the same target updates in place
  // instead of fading out and back in
  id: number;
}

const OPEN_DELAY_MS = 250;
const OPEN_DELAY_WARM_MS = 40;
const WARM_FORGET_MS = 350;

const TOOLTIP_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const TOOLTIP_IN = { opacity: 0, scale: 0.96 };
const TOOLTIP_SHOWN = { opacity: 1, scale: 1 };
const TOOLTIP_POP = {
  initial: TOOLTIP_IN,
  animate: TOOLTIP_SHOWN,
  exit: TOOLTIP_IN,
  transition: { duration: 0.12, ease: TOOLTIP_EASE },
};

const TOOLTIP_SURFACE_CLASS =
  "relative rounded-[4px] border-0 bg-white px-2.5 py-1 text-caption font-medium text-[#18181b] shadow-lg shadow-black/12 whitespace-nowrap leading-tight select-none subpixel-antialiased dark:bg-[#1c1c1f] dark:text-white dark:shadow-xl dark:shadow-black/50 [[data-cover-glow=on]_&]:bg-white/60 dark:[[data-cover-glow=on]_&]:bg-black/45 [[data-cover-glow=on]_&]:backdrop-blur-[24px] [[data-cover-glow=on]_&]:backdrop-saturate-150 [[data-cover-glow=on]_&]:shadow-black/10 dark:[[data-cover-glow=on]_&]:shadow-black/25";

const FLOAT_ARROW_CLASS =
  "fill-white dark:fill-[#1c1c1f] [[data-cover-glow=on]_&]:fill-white/60 dark:[[data-cover-glow=on]_&]:fill-black/45";

// follows the pointer over its element, up and to its left (CursorFloat), trailing it smoothly
function GlobalTooltipPortal({ text }: TooltipTargetData) {
  return (
    <CursorFloat className="z-[9999]">
      <motion.div
        role="tooltip"
        {...TOOLTIP_POP}
        className={TOOLTIP_SURFACE_CLASS}
        style={{ textRendering: "geometricPrecision" }}
      >
        {text}
        <FloatArrow fillClassName={FLOAT_ARROW_CLASS} />
      </motion.div>
    </CursorFloat>
  );
}

/** the element's own title text, or null when it has none worth showing */
function tooltipTextOf(el: Element): string | null {
  const text = el.getAttribute("data-tooltip")?.trim();
  return text ? text : null;
}

/**
 * Moves a native title onto data-tooltip (keeping native hover bubbles from ever appearing),
 * mirroring it into aria-label when nothing labels the element yet.
 */
function adoptTitle(el: HTMLElement): void {
  const raw = el.getAttribute("title");
  const text = raw?.trim();
  if (!text) return;
  el.setAttribute("data-tooltip", text);
  if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", text);
  el.removeAttribute("title");
}

/** swaps any title attribute inside a freshly added subtree */
function adoptTitlesIn(root: ParentNode): void {
  if ("getAttribute" in root && (root as HTMLElement).hasAttribute("title")) {
    adoptTitle(root as HTMLElement);
  }
  const titled = root.querySelectorAll<HTMLElement>("[title]");
  for (const el of titled) adoptTitle(el);
}

/**
 * Global lightweight tooltip manager:
 * 1. Proactively intercepts and neutralizes native HTML `title` attributes across the app,
 *    preventing Chromium's default OS tooltip from ever showing up.
 * 2. Displays a clean, custom, theme-consistent floating tooltip for `[title]` and `[data-tooltip]`.
 */
export function GlobalTooltip() {
  const [activeTooltip, setActiveTooltip] = useState<ActiveTooltip | null>(
    null,
  );
  const showCountRef = useRef(0);
  const targetRef = useRef<HTMLElement | null>(null);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warmRef = useRef(false);
  const warmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopOpenTimer = () => {
    if (!openTimerRef.current) return;
    clearTimeout(openTimerRef.current);
    openTimerRef.current = null;
  };

  const close = () => {
    stopOpenTimer();
    targetRef.current = null;
    setActiveTooltip(null);
    if (warmTimerRef.current) clearTimeout(warmTimerRef.current);
    // a tooltip opened right after closing appears without the full delay
    warmTimerRef.current = setTimeout(() => {
      warmRef.current = false;
    }, WARM_FORGET_MS);
  };

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined")
      return;

    // the hovered element's text changed while its tooltip is up (a volume
    // percent, a toggled label): show the new text without waiting for a re-hover
    const followTextChange = (el: HTMLElement) => {
      if (el !== targetRef.current) return;
      const text = tooltipTextOf(el);
      if (!text) {
        close();
        return;
      }
      setActiveTooltip((shown) =>
        shown && shown.text !== text ? { ...shown, text } : shown,
      );
    };

    // Strip titles initially
    adoptTitlesIn(document.body);

    // Observe future DOM insertions or title mutations
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "childList") {
          for (const node of record.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              adoptTitlesIn(node as HTMLElement);
            }
          }
        } else if (record.type === "attributes") {
          const el = record.target as HTMLElement;
          if (el.hasAttribute("title")) adoptTitle(el);
          followTextChange(el);
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["title", "data-tooltip"],
    });

    const onPointerOver = (event: PointerEvent) => {
      const rawTarget = event.target as HTMLElement | null;
      if (!rawTarget) return;

      // Immediately neutralize any title on hover (in case it wasn't stripped yet)
      const titled = rawTarget.closest<HTMLElement>("[title]");
      if (titled) adoptTitle(titled);

      const target = rawTarget.closest<HTMLElement>("[data-tooltip]");
      if (!target || target.closest("[data-no-tooltip]")) return;
      if (!tooltipTextOf(target)) return;
      if (targetRef.current === target) return;

      stopOpenTimer();
      targetRef.current = target;

      const show = () => {
        if (targetRef.current !== target) return;
        const rect = target.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        // read again: the text may have changed during the open delay
        const text = tooltipTextOf(target);
        if (!text) return;

        warmRef.current = true;
        showCountRef.current += 1;
        setActiveTooltip({ id: showCountRef.current, text });
      };

      const delay = warmRef.current ? OPEN_DELAY_WARM_MS : OPEN_DELAY_MS;
      openTimerRef.current = setTimeout(show, delay);
    };

    const onPointerOut = (event: PointerEvent) => {
      const target = targetRef.current;
      if (!target) return;
      const related = event.relatedTarget as Node | null;
      if (related && target.contains(related)) return;
      close();
    };

    const onPointerDown = () => close();
    const onScroll = () => close();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("pointerover", onPointerOver, true);
    document.addEventListener("pointerout", onPointerOut, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", close);

    return () => {
      observer.disconnect();
      stopOpenTimer();
      if (warmTimerRef.current) clearTimeout(warmTimerRef.current);
      document.removeEventListener("pointerover", onPointerOver, true);
      document.removeEventListener("pointerout", onPointerOut, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", close);
    };
  }, []);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {activeTooltip && (
        <GlobalTooltipPortal key={activeTooltip.id} text={activeTooltip.text} />
      )}
    </AnimatePresence>,
    document.body,
  );
}

export default GlobalTooltip;
