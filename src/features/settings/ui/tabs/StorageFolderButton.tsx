import { useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FolderOpenLine } from "@mingcute/react";
import { cn } from "@/shared/lib";
import { SMOOTH_EASE } from "./StorageOverview";

const ICON_SIZE = 28;
const GLYPH_SIZE = 16;
const PADDING_LEFT = 10;
const PADDING_RIGHT = 4;
const LABEL_SHIFT = 8;
const LABEL_HIDDEN = { x: LABEL_SHIFT, opacity: 0, filter: "blur(3px)" };
const LABEL_SHOWN = { x: 0, opacity: 1, filter: "blur(0px)" };
const WIDTH_TRANSITION = { duration: 0.4, ease: SMOOTH_EASE };
const LABEL_TRANSITION = { duration: 0.3, ease: SMOOTH_EASE };
const BUTTON_BASE_CLASS =
  "relative flex h-[28px] shrink-0 cursor-pointer items-center justify-end overflow-hidden rounded-full border-0 text-caption font-[500] transition-colors duration-300";
const MEASURE_CLASS =
  "pointer-events-none invisible absolute whitespace-nowrap";

/** width of the pill once the label has rolled in */
function expandedWidth(labelWidth: number): number {
  return PADDING_LEFT + labelWidth + ICON_SIZE + PADDING_RIGHT;
}

export function StorageFolderButton({
  label,
  onOpen,
}: {
  label: string;
  onOpen: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const measureRef = useRef<HTMLSpanElement>(null);
  const [labelWidth, setLabelWidth] = useState(0);

  useLayoutEffect(() => {
    if (measureRef.current) {
      setLabelWidth(Math.ceil(measureRef.current.offsetWidth));
    }
  }, [label]);

  const width = hovered ? expandedWidth(labelWidth) : ICON_SIZE + PADDING_RIGHT;
  const reveal = () => setHovered(true);
  const hide = () => setHovered(false);

  return (
    <motion.button
      type="button"
      aria-label={label}
      onMouseEnter={reveal}
      onMouseLeave={hide}
      onFocus={reveal}
      onBlur={hide}
      onClick={onOpen}
      initial={false}
      animate={{ width }}
      transition={WIDTH_TRANSITION}
      className={cn(
        BUTTON_BASE_CLASS,
        hovered
          ? "bg-fill text-text-primary"
          : "bg-transparent text-text-tertiary",
      )}
      style={{
        paddingLeft: hovered ? PADDING_LEFT : 0,
        paddingRight: PADDING_RIGHT,
      }}
    >
      <span ref={measureRef} aria-hidden className={MEASURE_CLASS}>
        {label}
      </span>
      <AnimatePresence initial={false}>
        {hovered ? (
          <motion.span
            key="label"
            className="whitespace-nowrap"
            initial={LABEL_HIDDEN}
            animate={LABEL_SHOWN}
            exit={LABEL_HIDDEN}
            transition={LABEL_TRANSITION}
          >
            {label}
          </motion.span>
        ) : null}
      </AnimatePresence>
      <span
        className="flex shrink-0 items-center justify-center"
        style={{ width: ICON_SIZE, height: ICON_SIZE }}
      >
        <FolderOpenLine size={GLYPH_SIZE} />
      </span>
    </motion.button>
  );
}
