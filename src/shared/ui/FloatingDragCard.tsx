import { memo, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

export interface FloatingDragCardProps {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  width: number;
  children: ReactNode;
}

const CARD_CLASS =
  "fixed top-0 left-0 pointer-events-none z-[99999] select-none rounded-control bg-bg-primary border border-border-primary overflow-hidden";
const BODY_CLASS = "w-full h-full bg-border-alpha-14";

/** places the card so the grabbed point (offsetX/offsetY inside it) sits at the pointer */
function dragTransform(
  x: number,
  y: number,
  offsetX: number,
  offsetY: number,
): string {
  return `translate3d(${x - offsetX}px, ${y - offsetY}px, 0)`;
}

function FloatingDragCard({
  x,
  y,
  offsetX,
  offsetY,
  width,
  children,
}: FloatingDragCardProps) {
  if (typeof document === "undefined") return null;

  const style: CSSProperties = {
    width: `${width}px`,
    transform: dragTransform(x, y, offsetX, offsetY),
    willChange: "transform",
  };

  return createPortal(
    <div className={CARD_CLASS} style={style}>
      <div className={BODY_CLASS}>{children}</div>
    </div>,
    document.body,
  );
}

export default memo(FloatingDragCard);
