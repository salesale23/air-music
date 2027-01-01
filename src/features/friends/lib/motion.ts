export const EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

const ROW_FOLD = {
  overflow: "hidden",
  marginBottom: 0,
  marginTop: 0,
  height: 0,
  scale: 0.94,
  opacity: 0,
};

export const ROW_TRANSITION = { ease: EASE, duration: 0.22 };

/** a row leaves by sliding up and shrinking as its height collapses */
export const ROW_MOTION = {
  transition: ROW_TRANSITION,
  exit: ROW_FOLD,
  animate: { height: 56, scale: 1, y: 0, opacity: 1 },
  initial: { scale: 0.98, y: 4, opacity: 0 },
  layout: "position" as const,
};

export const FADE_MOTION = {
  transition: { ease: EASE, duration: 0.16 },
  animate: { opacity: 1 },
  initial: { opacity: 0 },
};
