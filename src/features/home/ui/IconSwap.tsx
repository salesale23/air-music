import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";

// Shared swap animation, slot classes and keys.
const SWAP_EASE: [number, number, number, number] = [0.32, 0.72, 0, 1];
const SWAP_TRANSITION = { duration: 0.18, ease: SWAP_EASE };
const SWAP_MOTION = {
  initial: { opacity: 0, scale: 0.5 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.5 },
  transition: SWAP_TRANSITION,
};
const SLOT_CLASS = "relative block shrink-0";
const STAGE_CLASS = "absolute inset-0 flex items-center justify-center";
const SPINNER_CLASS =
  "block h-[14px] w-[14px] animate-spin rounded-full border-[2px] border-current border-t-transparent opacity-80";
const SPINNER_KEY = "spinner";
const ICON_KEY = "icon";
const DEFAULT_SIZE = 16;

/**
 * Fixed-size icon slot for button labels: swaps an icon for a spinner in place
 * using a combined scale and fade, rather than adding the spinner alongside
 * it, so the button label keeps its position.
 */
export default function IconSwap({
  loading,
  size = DEFAULT_SIZE,
  children,
}: {
  loading: boolean;
  size?: number;
  children: ReactNode;
}) {
  const content = loading ? (
    <motion.span key={SPINNER_KEY} {...SWAP_MOTION} className={STAGE_CLASS}>
      <span className={SPINNER_CLASS} />
    </motion.span>
  ) : (
    <motion.span key={ICON_KEY} {...SWAP_MOTION} className={STAGE_CLASS}>
      {children}
    </motion.span>
  );

  return (
    <span
      aria-hidden
      className={SLOT_CLASS}
      style={{ width: size, height: size }}
    >
      <AnimatePresence initial={false}>{content}</AnimatePresence>
    </span>
  );
}
