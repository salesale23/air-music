import { motion } from "framer-motion";
import { useLowQualityMode } from "@/shared/lib/lowQuality";
import LocalFilesCover from "./LocalFilesCover";

interface LocalDropStackProps {
  fileCount: number;
}

// Fan layout, motion presets and class tokens for the stacked file cards.
const FAN = [
  { rotate: -12, x: -34, y: 10, opacity: 0.55 },
  { rotate: 11, x: 34, y: 8, opacity: 0.7 },
];
const MAX_STACK = 3;
const SPRING_TYPE = "spring" as const;
const FLOAT_EASE = "easeInOut" as const;
const FLOAT_DURATION = 2.4;
const FLOAT_OFFSETS = [0, -6, 0];
const FAN_SPRING = {
  type: SPRING_TYPE,
  stiffness: 260,
  damping: 22,
  delay: 0.04,
};
const CARD_SPRING = { type: SPRING_TYPE, stiffness: 320, damping: 20 };
const FLOAT_TRANSITION = {
  duration: FLOAT_DURATION,
  repeat: Infinity,
  ease: FLOAT_EASE,
};
const STILL_TRANSITION = { duration: 0 };
const HIDDEN_CARD = { rotate: 0, x: 0, y: 0, opacity: 0 };
const FRONT_INITIAL = { scale: 0.82, rotate: -6, y: 14 };
const STACK_CLASS = "relative h-[132px] w-[132px]";
const BACK_CARD_CLASS =
  "absolute inset-0 overflow-hidden rounded-[16px] shadow-xl";
const FRONT_CARD_CLASS =
  "absolute inset-0 overflow-hidden rounded-[16px] shadow-2xl ring-1 ring-white/15";

export default function LocalDropStack({ fileCount }: LocalDropStackProps) {
  const lowQuality = useLowQualityMode();
  const fanLimit = Math.max(0, Math.min(fileCount, MAX_STACK) - 1);
  const fanned = FAN.slice(0, fanLimit);
  const frontY = lowQuality ? 0 : FLOAT_OFFSETS;
  const frontTransition = {
    scale: CARD_SPRING,
    rotate: CARD_SPRING,
    y: lowQuality ? STILL_TRANSITION : FLOAT_TRANSITION,
  };

  return (
    <div className={STACK_CLASS}>
      {fanned.map((card, index) => (
        <motion.div
          key={index}
          initial={HIDDEN_CARD}
          animate={card}
          transition={FAN_SPRING}
          className={BACK_CARD_CLASS}
        >
          <LocalFilesCover />
        </motion.div>
      ))}
      <motion.div
        initial={FRONT_INITIAL}
        animate={{ scale: 1, rotate: 0, y: frontY }}
        transition={frontTransition}
        className={FRONT_CARD_CLASS}
      >
        <LocalFilesCover />
      </motion.div>
    </div>
  );
}
