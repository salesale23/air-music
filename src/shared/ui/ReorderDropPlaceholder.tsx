import { memo, type CSSProperties } from "react";

interface ReorderDropPlaceholderProps {
  className?: string;
  style?: CSSProperties;
}

const PLACEHOLDER_CLASS =
  "w-full h-full rounded-control bg-border-alpha-14 pointer-events-none select-none transition-opacity duration-150";

/** dashed-free empty slot left behind where a dragged row used to sit */
function ReorderDropPlaceholder({
  className = "",
  style,
}: ReorderDropPlaceholderProps) {
  return <div style={style} className={`${PLACEHOLDER_CLASS} ${className}`} />;
}

export default memo(ReorderDropPlaceholder);
