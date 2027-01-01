import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { useDismiss } from "@/shared/hooks";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  /** Optional icon/emoji rendered before the label */
  icon?: React.ReactNode;
}

export interface SelectProps<T extends string = string> {
  options: SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Where to anchor the dropdown. Default: "bottom-left" */
  align?: "bottom-left" | "bottom-right";
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
  variant?: "default" | "transparent";
}

const CHECK_ICON_CLASS = "shrink-0 text-text-primary";
const MARQUEE_SHELL_CLASS = "relative flex-1 overflow-hidden text-left";
const MARQUEE_TRACK_CLASS = "inline-block whitespace-nowrap";
const MENU_PANEL_CLASS =
  "fixed z-[9999] overflow-hidden rounded-control border border-border-primary bg-bg-primary p-[6px]";
const MENU_STACK_CLASS = "flex flex-col gap-[2px]";
const OPTION_ICON_ROW_CLASS = "flex items-center gap-[8px] min-w-0";
const ICON_HOLDER_CLASS = "shrink-0 flex items-center";
const TRIGGER_LABEL_ROW_CLASS =
  "inline-flex items-center gap-[7px] truncate min-w-0";
const TRUNCATE_CLASS = "truncate";
const MASK_TRANSITION = "mask-image 200ms ease, -webkit-mask-image 200ms ease";

const ChevronIcon = ({ open }: { open: boolean }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    aria-hidden="true"
    className={`shrink-0 text-text-tertiary transition-transform duration-150 ${open ? "rotate-180" : ""}`}
  >
    <path
      d="M2.5 4.5L6 8L9.5 4.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CheckIcon = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    aria-hidden="true"
    className={CHECK_ICON_CLASS}
  >
    <path
      d="M2 6.5L4.5 9L10 3"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

function ScrollingLabel({ text }: { text: string }) {
  const outerRef = useRef<HTMLSpanElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const measure = () => {
      const distance = Math.round(inner.scrollWidth - outer.clientWidth);
      setShift(distance > 4 ? distance : 0);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    return () => observer.disconnect();
  }, [text]);

  const maskImage = isHovered
    ? "linear-gradient(to right, transparent 0px, black 10px, black calc(100% - 12px), transparent 100%)"
    : "linear-gradient(to right, black 0px, black calc(100% - 12px), transparent 100%)";
  const maskStyle =
    shift > 0
      ? {
          maskImage,
          WebkitMaskImage: maskImage,
          transition: MASK_TRANSITION,
        }
      : undefined;

  const shifting = isHovered && shift > 0;

  return (
    <span
      ref={outerRef}
      className={MARQUEE_SHELL_CLASS}
      style={maskStyle}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <span
        ref={innerRef}
        className={MARQUEE_TRACK_CLASS}
        style={{
          transform: shifting ? `translateX(-${shift + 8}px)` : "translateX(0)",
          transition: isHovered
            ? `transform ${Math.max(800, shift * 12)}ms linear`
            : "transform 300ms ease",
        }}
      >
        {text}
      </span>
    </span>
  );
}

export function Select<T extends string = string>({
  options,
  value,
  onChange,
  align = "bottom-left",
  placeholder,
  disabled = false,
  className = "",
  "aria-label": ariaLabel,
  variant = "default",
}: SelectProps<T>) {
  // oxlint-disable-next-line no-unused-vars
  const placeholderText =
    placeholder ??
    createTranslatorSync(getStoredLocale())("select.placeholder");
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [panelStyle, setPanelStyle] = useState<React.CSSProperties>({});

  const current = options.find((option) => option.value === value);
  const isTransparent = variant === "transparent";
  // airy but never see-through: blurred elevated fill kills bg bleed
  const surfaceClass = className.includes("bg-")
    ? ""
    : isTransparent
      ? "bg-bg-elevated/60 backdrop-blur-md"
      : "bg-bg-primary";
  const borderClass = "border-border-primary";
  const hoverClass = isTransparent
    ? "hover:bg-bg-elevated"
    : "hover:bg-border-alpha-14";

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!isOpen || !trigger || !menu) return;

    const box = trigger.getBoundingClientRect();
    menu.style.top = `${box.bottom + 6}px`;
    menu.style.bottom = "";
    if (align === "bottom-right") {
      menu.style.right = `${window.innerWidth - box.right}px`;
      menu.style.left = "";
    } else {
      menu.style.left = `${box.left}px`;
      menu.style.right = "";
    }
    const minWidth = Math.max(box.width, 150);
    menu.style.minWidth = `${minWidth}px`;
    menu.style.width = "max-content";
    menu.style.maxWidth = "calc(100vw - 32px)";

    const menuBox = menu.getBoundingClientRect();
    const flipped = menuBox.bottom > window.innerHeight;
    setPanelStyle({
      top: flipped ? box.top - menuBox.height - 6 : box.bottom + 6,
      minWidth,
      width: "max-content",
      maxWidth: "calc(100vw - 32px)",
      ...(align === "bottom-right"
        ? { right: window.innerWidth - box.right }
        : { left: box.left }),
    });
  }, [isOpen, align]);

  useDismiss(isOpen, () => setIsOpen(false), menuRef, triggerRef);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((v) => !v)}
        className={`inline-flex h-[36px] items-center justify-between gap-[8px] rounded-control border ${borderClass} ${surfaceClass} px-[12px] text-body font-[400] text-text-primary transition-colors ${hoverClass} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-primary/70 focus-visible:ring-offset-1 focus-visible:ring-offset-bg-primary disabled:pointer-events-none disabled:opacity-50 cursor-pointer ${className}`.trim()}
      >
        <span className={TRIGGER_LABEL_ROW_CLASS}>
          {current?.icon && (
            <span className={ICON_HOLDER_CLASS}>{current.icon}</span>
          )}
          <span className={TRUNCATE_CLASS}>
            {current?.label ?? placeholder}
          </span>
        </span>
        <ChevronIcon open={isOpen} />
      </button>

      {createPortal(
        <AnimatePresence>
          {isOpen && (
            <motion.div
              key="select-menu"
              ref={menuRef}
              role="listbox"
              initial={{ opacity: 0, scale: 0.96, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -4 }}
              transition={{ duration: 0.13, ease: "easeOut" }}
              className={MENU_PANEL_CLASS}
              style={panelStyle}
            >
              <div className={MENU_STACK_CLASS}>
                {options.map((option) => {
                  const isActive = option.value === value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onClick={() => {
                        onChange(option.value);
                        setIsOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-[8px] rounded-control px-[10px] py-[7px] text-body transition-colors ${
                        isActive
                          ? "bg-border-alpha-14 text-text-primary"
                          : "bg-transparent text-text-secondary hover:bg-border-alpha-14 hover:text-text-primary"
                      } border-none cursor-pointer`}
                      style={{
                        fontWeight: isActive ? 500 : 400,
                      }}
                    >
                      <span className={OPTION_ICON_ROW_CLASS}>
                        {option.icon && (
                          <span className={ICON_HOLDER_CLASS}>
                            {option.icon}
                          </span>
                        )}
                        <ScrollingLabel text={option.label} />
                      </span>
                      {isActive && <CheckIcon />}
                    </button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

export default Select;
