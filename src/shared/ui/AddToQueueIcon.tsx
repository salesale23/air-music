import { AnimatePresence, motion } from "framer-motion";
import { AddLine, CheckLine } from "@mingcute/react";

/** Shared pop animation for the glyph that swaps in and out of a button. */
const GLYPH_MOTION = {
  initial: { opacity: 0, scale: 0.5 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.5 },
  transition: { duration: 0.08 },
} as const;

const GLYPH_BASE_CLASS = "flex items-center justify-center shrink-0";
const ADDED_GLYPH_CLASS = `${GLYPH_BASE_CLASS} text-accent-brand-text`;
const GLYPH_SIZE = 16;

export interface AddToQueueIconProps {
  /** true once the tracks have been queued: shows the accent check */
  added: boolean;
}

/**
 * Icon of the "add to queue" action. Pops from a plus to an accent check mark
 * and back when the tracks leave the queue again.
 */
export function AddToQueueIcon({ added }: AddToQueueIconProps) {
  return (
    <AnimatePresence mode="wait">
      {added ? (
        <motion.span
          key="check"
          {...GLYPH_MOTION}
          className={ADDED_GLYPH_CLASS}
        >
          <CheckLine size={GLYPH_SIZE} />
        </motion.span>
      ) : (
        <motion.span key="add" {...GLYPH_MOTION} className={GLYPH_BASE_CLASS}>
          <AddLine size={GLYPH_SIZE} />
        </motion.span>
      )}
    </AnimatePresence>
  );
}

export default AddToQueueIcon;
