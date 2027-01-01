import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useDismiss } from "@/shared/hooks";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import ScrollableText from "./ScrollableText";

export interface DropdownMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void | Promise<void>;
  danger?: boolean;
  disabled?: boolean;
  /** persistent highlight for the currently selected option */
  active?: boolean;
}

export interface DropdownMenuProps {
  trigger: React.ReactNode;
  items: DropdownMenuItem[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  position?: { x: number; y: number } | null;
  side?: "top" | "bottom";
  align?: "start" | "end";
  solid?: boolean;
  matchTriggerWidth?: boolean;
}

const TRIGGER_HOST_CLASS = "relative inline-flex";
const ITEM_LIST_CLASS = "flex flex-col gap-[1px]";
const ITEM_ROW_BASE = `group flex w-full h-[30px] items-center gap-[8px] rounded-control px-[9px] text-body font-normal transition-colors border-none bg-transparent text-left cursor-pointer select-none outline-none`;
const ITEM_ICON_BASE = `shrink-0 flex items-center justify-center text-title`;
const ROLL_LABEL_CLASS = "min-w-0 flex-1";
const STATIC_LABEL_CLASS = "truncate flex-1";

function useAnchoredStyle(
  panelRef: RefObject<HTMLDivElement | null>,
  anchored: boolean,
  anchor: { x: number; y: number } | null | undefined,
  isOpen: boolean,
  side: "top" | "bottom" = "bottom",
  align: "start" | "end" = "start",
): React.CSSProperties {
  const [style, setStyle] = useState<React.CSSProperties>(() =>
    anchor ? { left: anchor.x, top: anchor.y } : {},
  );

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!anchored || !anchor || !panel) return;
    const rect = panel.getBoundingClientRect();
    const height = Math.max(rect.height, panel.scrollHeight);
    let left = align === "end" ? anchor.x - rect.width : anchor.x;
    let top = side === "top" ? anchor.y - height : anchor.y;
    let maxHeight: number | undefined;

    if (left + rect.width > window.innerWidth) {
      left = window.innerWidth - rect.width - 8;
    }
    if (left < 8) left = 8;

    const belowSpace = window.innerHeight - anchor.y - 8;
    const aboveSpace = anchor.y - 16;
    if (side !== "top" && height > belowSpace) {
      if (aboveSpace > belowSpace) {
        maxHeight = Math.min(height, aboveSpace);
        top = anchor.y - maxHeight - 8;
      } else {
        maxHeight = belowSpace;
      }
    }
    if (side === "top" && height > aboveSpace + 8) {
      maxHeight = aboveSpace + 8;
      top = 8;
    }
    if (top < 8) top = 8;

    setStyle({ left, top, maxHeight });
  }, [anchored, anchor, isOpen, panelRef, side, align]);

  return style;
}

export default function DropdownMenu({
  trigger,
  items,
  open: openProp,
  onOpenChange,
  position,
  side = "bottom",
  align = "start",
  solid = false,
  matchTriggerWidth = false,
}: DropdownMenuProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = openProp ?? uncontrolledOpen;
  const changeOpen = onOpenChange ?? setUncontrolledOpen;
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [hoveredItem, setHoveredItem] = useState<string | null>(null);
  const [anchorWidth, setAnchorWidth] = useState<number | undefined>(undefined);
  const [anchorPoint, setAnchorPoint] = useState<{
    x: number;
    y: number;
  } | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (position || !open || !root) return;
    const rect = root.getBoundingClientRect();
    setAnchorPoint({
      x: align === "end" ? rect.right : rect.left,
      y: side === "top" ? rect.top - 4 : rect.bottom + 4,
    });
    if (matchTriggerWidth) setAnchorWidth(rect.width);
  }, [open, position, side, align, matchTriggerWidth]);

  const anchor = position || anchorPoint;
  const anchored = Boolean(anchor);
  const anchoredStyle = useAnchoredStyle(
    panelRef,
    anchored,
    anchor,
    open,
    side,
    align,
  );

  useDismiss(open, () => changeOpen(false), panelRef, rootRef);

  const fitStyle = anchored
    ? {
        ...anchoredStyle,
        ...(matchTriggerWidth && anchorWidth ? { width: anchorWidth } : {}),
      }
    : {};

  const panel = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="dropdown-menu"
          ref={panelRef}
          data-dropdown-menu="true"
          initial={{ opacity: 0, scale: 0.96, y: side === "top" ? 2 : -2 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: side === "top" ? 2 : -2 }}
          transition={{ duration: 0.1, ease: "easeOut" }}
          className={`overflow-y-auto overscroll-contain rounded-[11px] p-[4px] ${
            matchTriggerWidth ? "" : "min-w-[160px]"
          } border-0 ${solid ? "bg-bg-panel" : "bg-bg-panel/90 backdrop-blur-2xl"} ${
            anchored
              ? "fixed z-[99999]"
              : side === "top"
                ? "absolute right-0 bottom-full mb-1 z-50"
                : "absolute right-0 top-full mt-1 z-50"
          }`}
          style={fitStyle}
          onClick={(e) => e.stopPropagation()}
        >
          <div className={ITEM_LIST_CLASS}>
            {items.map((item) => {
              const toneClass = item.danger
                ? "text-red-400 hover:bg-red-500/10 hover:text-red-400"
                : "text-text-primary hover:bg-fill";
              const iconTone = item.danger
                ? "text-red-400"
                : "text-text-secondary group-hover:text-text-primary";
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={item.disabled}
                  onMouseEnter={() => setHoveredItem(item.id)}
                  onMouseLeave={() =>
                    setHoveredItem((prev) => (prev === item.id ? null : prev))
                  }
                  onClick={async (e) => {
                    e.stopPropagation();
                    changeOpen(false);
                    await item.onClick();
                  }}
                  className={`${ITEM_ROW_BASE} ${toneClass} ${
                    item.active ? "bg-fill" : ""
                  } disabled:pointer-events-none disabled:opacity-40`}
                  aria-current={item.active ? "true" : undefined}
                >
                  {item.icon && (
                    <span
                      className={`${ITEM_ICON_BASE} ${iconTone} transition-colors`}
                    >
                      {item.icon}
                    </span>
                  )}
                  {matchTriggerWidth ? (
                    <ScrollableText
                      text={item.label}
                      isParentHovered={hoveredItem === item.id}
                      className={ROLL_LABEL_CLASS}
                    />
                  ) : (
                    <span className={STATIC_LABEL_CLASS}>{item.label}</span>
                  )}
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div
      ref={rootRef}
      className={TRIGGER_HOST_CLASS}
      onClick={(e) => {
        if (!position) {
          e.stopPropagation();
          changeOpen(!open);
        }
      }}
    >
      {trigger}
      {anchored && typeof document !== "undefined"
        ? createPortal(panel, document.body)
        : panel}
    </div>
  );
}
