import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { cn } from "@/shared/lib";
import { VolumePicker } from "./VolumePicker";
import { FullscreenCoverArt } from "./FullscreenCoverArt";
import { FullscreenTrackInfo } from "./FullscreenTrackInfo";
import { FullscreenTimeline } from "./FullscreenTimeline";
import { FullscreenTransportControls } from "./FullscreenTransportControls";
import {
  BASE_COLUMN_WIDTH,
  fullscreenColumnScale,
} from "../lib/fullscreenScale";

function useFullscreenColumnScale(): number {
  const [columnScale, setColumnScale] = useState(() =>
    fullscreenColumnScale(window.innerWidth, window.innerHeight),
  );

  useEffect(() => {
    const syncScale = () =>
      setColumnScale(
        fullscreenColumnScale(window.innerWidth, window.innerHeight),
      );
    syncScale();
    window.addEventListener("resize", syncScale);
    return () => window.removeEventListener("resize", syncScale);
  }, []);

  return columnScale;
}

interface PlayerUiElementsProps {
  onDuration?: (duration: number) => void;
  onClose?: () => void;
  layout?: "vertical" | "horizontal";
}

const LAYOUT_TRANSITION = {
  duration: 0.5,
  ease: [0.22, 1, 0.36, 1],
} as const;

// layout tokens for the stacked (vertical) and side-by-side (horizontal) forms
const COLUMN_BASE_CLASS = "min-w-[240px]";
const COLUMN_VERTICAL_CLASS = "w-[min(340px,32vw,calc(100vh-340px))]";
const COLUMN_HORIZONTAL_CLASS = "w-[min(360px,34vw,calc(100vh-200px))]";
const ROOT_BASE_CLASS = "flex";
const ROOT_HORIZONTAL_CLASS = "flex-row items-stretch gap-[56px]";
const ROOT_VERTICAL_CLASS = "flex-col";
const COVER_WRAPPER_CLASS = "relative";
const COVER_HORIZONTAL_CLASS = "aspect-square shrink-0";
const INFO_STACK_CLASS = "flex flex-col";
const INFO_OFFSET_CLASS = "mt-[24px]";
const TIMELINE_WRAPPER_CLASS = "mt-[16px]";
const TRANSPORT_WRAPPER_CLASS = "mt-[16px]";
const VOLUME_WRAPPER_CLASS = "mt-[16px] flex justify-center";
const VOLUME_CLASS = "w-full";
const VOLUME_ICON_CLASS =
  "text-rd-on-surface-variant hover:text-rd-on-surface";
const VOLUME_TRACK_BG = "#28224a";
const VOLUME_TRACK_ACTIVE_BG = "#332c5c";
const VOLUME_FILL_CLASS = "bg-rd-primary";
const VOLUME_ICON_SIZE = 18;
const POSITION_LAYOUT = "position";
const VOLUME_SIZE = "sm";

export function PlayerUiElements({
  onClose,
  layout = "vertical",
}: PlayerUiElementsProps) {
  const columnScale = useFullscreenColumnScale();
  const isScaled = columnScale > 1;
  const isHorizontal = layout === "horizontal";
  const columnWidth = Math.round(BASE_COLUMN_WIDTH * columnScale);
  const columnStyle = isScaled ? { width: columnWidth } : undefined;
  const compactColumnClass = cn(
    COLUMN_BASE_CLASS,
    !isScaled &&
      (isHorizontal ? COLUMN_HORIZONTAL_CLASS : COLUMN_VERTICAL_CLASS),
  );

  return (
    <motion.div
      layout
      transition={LAYOUT_TRANSITION}
      className={cn(
        ROOT_BASE_CLASS,
        isHorizontal ? ROOT_HORIZONTAL_CLASS : ROOT_VERTICAL_CLASS,
        !isHorizontal && compactColumnClass,
      )}
      style={isHorizontal ? undefined : columnStyle}
    >
      <motion.div
        layout
        transition={LAYOUT_TRANSITION}
        className={cn(
          COVER_WRAPPER_CLASS,
          isHorizontal && COVER_HORIZONTAL_CLASS,
        )}
      >
        <FullscreenCoverArt sizes={`${columnWidth}px`} />
      </motion.div>

      <motion.div
        layout={POSITION_LAYOUT}
        transition={LAYOUT_TRANSITION}
        className={cn(INFO_STACK_CLASS, isHorizontal && compactColumnClass)}
        style={isHorizontal ? columnStyle : undefined}
      >
        <div className={isHorizontal ? undefined : INFO_OFFSET_CLASS}>
          <FullscreenTrackInfo onClose={onClose} />
        </div>

        <div className={TIMELINE_WRAPPER_CLASS}>
          <FullscreenTimeline />
        </div>

        <div className={TRANSPORT_WRAPPER_CLASS}>
          <FullscreenTransportControls />
        </div>

        <div className={VOLUME_WRAPPER_CLASS}>
          <VolumePicker
            className={VOLUME_CLASS}
            size={VOLUME_SIZE}
            iconSize={VOLUME_ICON_SIZE}
            iconClassName={VOLUME_ICON_CLASS}
            trackBg={VOLUME_TRACK_BG}
            trackActiveBg={VOLUME_TRACK_ACTIVE_BG}
            fillClassName={VOLUME_FILL_CLASS}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}

export default PlayerUiElements;
