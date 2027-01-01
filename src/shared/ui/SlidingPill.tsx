import { motion, type Transition } from "framer-motion";
import { cn } from "@/shared/lib/utils";

function spring(stiffness: number, damping: number): Transition {
  return { type: "spring", stiffness, damping };
}

/** Firm spring for the pill behind the active option of a segmented control. */
export const SLIDING_PILL_SPRING: Transition = spring(500, 38);

/** Softer, quicker spring used by compact preset chips and tab pills. */
export const SLIDING_PILL_SOFT_SPRING: Transition = spring(450, 32);

export interface SlidingPillProps {
  /** shared layout id that lets the pill glide between the option slots */
  layoutId: string;
  /** visual look of the pill (background, radius, ring, shadow) */
  className: string;
  transition?: Transition;
  /** element to render: an inline span by default, or a div */
  as?: "span" | "div";
}

const PILL_INSET_CLASS = "absolute inset-0";

/**
 * The pill that slides behind the active option of a tab, segmented or preset
 * control. Callers style it; position and full-size inset live here.
 */
export function SlidingPill({
  layoutId,
  className,
  transition = SLIDING_PILL_SPRING,
  as = "span",
}: SlidingPillProps) {
  const classes = cn(PILL_INSET_CLASS, className);

  if (as === "div") {
    return (
      <motion.div
        layoutId={layoutId}
        transition={transition}
        className={classes}
      />
    );
  }

  return (
    <motion.span
      layoutId={layoutId}
      transition={transition}
      className={classes}
    />
  );
}

export default SlidingPill;
