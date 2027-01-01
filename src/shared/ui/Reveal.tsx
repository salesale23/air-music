import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useLowQualityMode } from "@/shared/lib/lowQuality";

const REVEAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const HIDDEN = { opacity: 0, y: 22 };
const SHOWN = { opacity: 1, y: 0 };
const DEFAULT_DURATION = 0.55;

export interface RevealProps {
  children: ReactNode;
  className?: string;
  /** seconds of extra wait before this block starts rising */
  delay?: number;
  /** how much of the block must be on screen before it rises (0-1) */
  amount?: number;
}

/**
 * Scroll-in reveal used by the Home sections: content rises and fades in the
 * first time it scrolls into view and then stays put (it never hides again).
 * With reduced motion or low quality mode the wrapper renders a plain div, so
 * nothing waits on an animation to become visible.
 */
export default function Reveal({
  children,
  className,
  delay = 0,
  amount = 0.08,
}: RevealProps) {
  const reduceMotion = useReducedMotion();
  const lowQuality = useLowQualityMode();

  if (reduceMotion || lowQuality) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      className={className}
      initial={HIDDEN}
      whileInView={SHOWN}
      viewport={{ once: true, amount, margin: "0px 0px -6% 0px" }}
      transition={{ duration: DEFAULT_DURATION, ease: REVEAL_EASE, delay }}
    >
      {children}
    </motion.div>
  );
}
