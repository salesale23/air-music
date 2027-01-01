import { useMemo, type CSSProperties, type ReactNode } from "react";
import useHorizontalScroll, {
  type UseHorizontalScrollResult,
} from "@/shared/hooks/useHorizontalScroll";

interface ScrollableRowProps {
  children: ReactNode;
  className?: string;
  overlayWidth?: string;
  leftOverlayClassName?: string;
  rightOverlayClassName?: string;
  dragCursor?: string;
  wheelMultiplier?: number;
  controller?: UseHorizontalScrollResult;
}

const EDGE_FADE_PX = 32;
const MASK_TRANSITION = "mask-image 0.25s ease, -webkit-mask-image 0.25s ease";

const SCROLLER_STYLE = {
  overflowX: "auto",
  display: "flex",
  scrollbarWidth: "none",
  msOverflowStyle: "none",
} as const;

/** horizontal fade mask that softens whichever edge has more content behind it */
function edgeMask(showsLeft: boolean, showsRight: boolean): string {
  const left = showsLeft
    ? `transparent 0px, black ${EDGE_FADE_PX}px`
    : "black 0px";
  const right = showsRight
    ? `black calc(100% - ${EDGE_FADE_PX}px), transparent 100%`
    : "black 100%";
  return `linear-gradient(to right, ${left}, ${right})`;
}

export function ScrollableRow({
  children,
  className = "",
  dragCursor,
  wheelMultiplier,
  controller,
}: ScrollableRowProps) {
  const internalController = useHorizontalScroll({
    dragCursor,
    wheelMultiplier,
  });

  const { scrollRef, showLeftShadow, showRightShadow, handlers } =
    controller ?? internalController;

  const maskStyle = useMemo<CSSProperties>(() => {
    const maskImage = edgeMask(showLeftShadow, showRightShadow);
    return {
      maskImage,
      WebkitMaskImage: maskImage,
      transition: MASK_TRANSITION,
    };
  }, [showLeftShadow, showRightShadow]);

  return (
    <div className="relative">
      <div
        ref={scrollRef}
        {...handlers}
        className={`no-scrollbar cursor-grab ${className}`}
        style={{ ...SCROLLER_STYLE, ...maskStyle }}
      >
        {children}
      </div>
    </div>
  );
}

export default ScrollableRow;
