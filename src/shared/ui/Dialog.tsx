import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { isWindowDraggingActive } from "@/shared/hooks";
import { isEscapeGuarded } from "@/shared/utils/escapeGuard";
import { cn } from "@/shared/lib";
import { PANEL_GLASS_CLASS } from "./Panel";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  maxWidth?: number | string;
  minHeight?: number | string;
  maxHeight?: number | string;
  /** Smoothly animates height changes (e.g. skeleton -> loaded data, tab switches). */
  animateHeight?: boolean;
  className?: string;
  backdropClassName?: string;
  zIndex?: number;
}

type CloseHandler = () => void;

// every open dialog puts its closer here; Escape is only offered to the newest one
const activeDialogs: CloseHandler[] = [];

const EASE_OUT_SOFT: [number, number, number, number] = [0.22, 1, 0.36, 1];
const BACKDROP_FADE = { duration: 0.2 };
const PANEL_HIDDEN = { opacity: 0, scale: 0.97, y: 10 };
const PANEL_SHOWN = { opacity: 1, scale: 1, y: 0 };
const PANEL_TRANSITION = { duration: 0.2, ease: EASE_OUT_SOFT };
const HEIGHT_TRANSITION = { duration: 0.22, ease: EASE_OUT_SOFT };
// how far the pointer may travel between press and release and still count as a click
const CLICK_SLOP_PX = 6;

const BACKDROP_CLASS =
  "fixed inset-0 z-[199] bg-black/15 backdrop-blur-[2px] rounded-item overflow-hidden";
const PANEL_CLASS = `pointer-events-auto w-full mx-[16px] max-h-[85vh] flex flex-col ${PANEL_GLASS_CLASS} border-0 shadow-[0_24px_80px_rgba(0,0,0,0.35)] overflow-hidden relative`;
const STAGE_CLASS =
  "fixed inset-0 z-[200] flex items-center justify-center pointer-events-none";

interface PressOrigin {
  x: number;
  y: number;
  target: EventTarget | null;
}

function isTopDialog(handler: CloseHandler): boolean {
  return activeDialogs[activeDialogs.length - 1] === handler;
}

/** whether releasing on the backdrop counts as a click on it rather than a drag or a click inside the panel */
function dismissesOnClick(
  origin: PressOrigin | null,
  event: ReactMouseEvent<HTMLDivElement>,
): boolean {
  if (isWindowDraggingActive()) return false;
  if (!origin) return true;
  const travel = Math.hypot(event.clientX - origin.x, event.clientY - origin.y);
  if (travel > CLICK_SLOP_PX) return false;
  if (
    origin.target !== event.currentTarget &&
    (origin.target as HTMLElement)?.closest?.("[data-dialog-container]")
  ) {
    return false;
  }
  return true;
}

export default function Dialog({
  open,
  onOpenChange,
  children,
  maxWidth = 360,
  minHeight,
  maxHeight,
  animateHeight = false,
  className = "",
  backdropClassName,
  zIndex,
}: DialogProps) {
  const [mounted, setMounted] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number | "auto">("auto");
  const originRef = useRef<PressOrigin | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // with animateHeight the panel's height is driven by the content's measured height
  useLayoutEffect(() => {
    if (!animateHeight || !open || !mounted) {
      setMeasuredHeight("auto");
      return;
    }
    const el = contentRef.current;
    if (!el) return;
    const measure = () => {
      const next = el.offsetHeight;
      if (next > 0) setMeasuredHeight(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [animateHeight, open, mounted]);

  useEffect(() => {
    if (!open) return;

    const closeHandler: CloseHandler = () => onOpenChange(false);
    activeDialogs.push(closeHandler);

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // A recorder (or similar) is waiting for keys: let it cancel itself first
      if (isEscapeGuarded()) return;
      // Only the top-most open dialog closes on Escape; parent dialogs stay open
      if (!isTopDialog(closeHandler)) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      onOpenChange(false);
    };

    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      const idx = activeDialogs.indexOf(closeHandler);
      if (idx !== -1) {
        activeDialogs.splice(idx, 1);
      }
    };
  }, [open, onOpenChange]);

  if (!mounted || typeof document === "undefined") return null;

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    originRef.current = { x: e.clientX, y: e.clientY, target: e.target };
  };

  const handleBackdropClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (dismissesOnClick(originRef.current, e)) onOpenChange(false);
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="dialog-backdrop"
          data-dialog-backdrop="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={BACKDROP_FADE}
          className={cn(BACKDROP_CLASS, backdropClassName)}
          style={zIndex ? { zIndex: zIndex - 1 } : undefined}
          onPointerDown={handlePointerDown}
          onClick={handleBackdropClick}
        />
      )}
      {open && (
        <motion.div
          key="dialog"
          data-dialog-container="true"
          className={STAGE_CLASS}
          style={zIndex ? { zIndex } : undefined}
        >
          <motion.div
            initial={PANEL_HIDDEN}
            animate={PANEL_SHOWN}
            exit={PANEL_HIDDEN}
            transition={PANEL_TRANSITION}
            className={`${PANEL_CLASS} ${className || "pt-[20px]"}`}
            style={{ maxWidth, minHeight, ...(maxHeight ? { maxHeight } : {}) }}
          >
            {animateHeight ? (
              <motion.div
                animate={{ height: measuredHeight }}
                transition={HEIGHT_TRANSITION}
                className="overflow-hidden"
              >
                <div ref={contentRef} className="flex flex-col">
                  {children}
                </div>
              </motion.div>
            ) : (
              children
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
