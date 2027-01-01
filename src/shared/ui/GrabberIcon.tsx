import type { SVGProps } from "react";

const DEFAULT_SIZE = 18;
const STROKE_ROWS = [5.5, 10, 14.5] as const;

/** three stacked strokes used as a drag / reorder grabber */
export default function GrabberIcon({
  size = DEFAULT_SIZE,
  className,
  ...props
}: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
      {...props}
    >
      {STROKE_ROWS.map((y) => (
        <line key={y} x1="3.5" y1={y} x2="16.5" y2={y} />
      ))}
    </svg>
  );
}
