import type { ButtonHTMLAttributes, ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/shared/lib";

const NOTICE_ENTER = { opacity: 0, y: -16, scale: 0.98 } as const;
const NOTICE_SETTLED = { opacity: 1, y: 0, scale: 1 } as const;
const NOTICE_EXIT = { opacity: 0, y: -12, scale: 0.98 } as const;
const NOTICE_SPRING = { type: "spring", stiffness: 420, damping: 34 } as const;

const NOTICE_CARD_CLASS = cn(
  "fixed left-1/2 top-[44px] z-[9998] -translate-x-1/2",
  "flex p-[18px]",
  "rounded-[26px] bg-bg-elevated/55 shadow-[0_24px_80px_rgba(0,0,0,0.35)]",
  "backdrop-blur-[40px] backdrop-saturate-150",
);

const BUTTON_BASE =
  "h-[40px] rounded-item px-[18px] text-[14.5px] font-[500] transition-colors";

const PRIMARY_BUTTON_CLASS = "bg-text-primary/75 text-bg-primary/80";
const SECONDARY_BUTTON_CLASS = cn(
  "bg-black/[0.06] text-text-primary hover:bg-black/[0.1]",
  "dark:bg-white/[0.1] dark:hover:bg-white/[0.15]",
);

export interface TopNoticeProps {
  open: boolean;
  className?: string;
  children: ReactNode;
}

/** the floating glass card that drops in under the top edge for sign-in and verification prompts. */
export function TopNotice({ open, className, children }: TopNoticeProps) {
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-live="polite"
          data-no-window-drag
          initial={NOTICE_ENTER}
          animate={NOTICE_SETTLED}
          exit={NOTICE_EXIT}
          transition={NOTICE_SPRING}
          className={cn(NOTICE_CARD_CLASS, className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export interface TopNoticeButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary is the retry/waiting action (muted until clickable); secondary dismisses the notice */
  kind: "primary" | "secondary";
}

/** primary stays muted until it is clickable; hover only brightens it once enabled */
function buttonTone(
  kind: TopNoticeButtonProps["kind"],
  disabled: boolean,
): string {
  if (kind === "primary") {
    return cn(
      PRIMARY_BUTTON_CLASS,
      disabled ? "cursor-default" : "hover:bg-text-primary/90",
    );
  }
  return SECONDARY_BUTTON_CLASS;
}

export function TopNoticeButton({
  kind,
  className,
  ...rest
}: TopNoticeButtonProps) {
  const tone = buttonTone(kind, Boolean(rest.disabled));
  return (
    <button
      type="button"
      {...rest}
      className={cn(BUTTON_BASE, tone, className)}
    />
  );
}
