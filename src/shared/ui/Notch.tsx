import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { cn } from "@/shared/lib/utils";

const CORNER_R = 8;
const BODY_H = 30;
const FLARE_R = 15;
const BOTTOM_PAD = 4;
const MASK_BLEED = 4;

type NotchAlign = "start" | "center" | "end";

/** an SVG elliptical arc command for a rounded corner of the given radius */
function arc(radius: number, sweep: 0 | 1, x: number, y: number): string {
  return `A${radius} ${radius} 0 0 ${sweep} ${x} ${y}`;
}

function notchShape(align: NotchAlign, contentWidth: number) {
  const r = CORNER_R;
  const b = FLARE_R;
  if (align === "center") {
    const w = contentWidth + 2 * r;
    return {
      w,
      h: BODY_H,
      left: r,
      d:
        `M0 0H${w}` +
        arc(r, 0, w - r, r) +
        `V${BODY_H - b}` +
        arc(b, 1, w - r - b, BODY_H) +
        `H${r + b}` +
        arc(b, 1, r, BODY_H - b) +
        `V${r}` +
        arc(r, 0, 0, 0) +
        "Z",
    };
  }
  const w = contentWidth + r;
  if (align === "end") {
    return {
      w,
      h: BODY_H + r,
      left: r,
      d:
        `M0 0H${w}V${BODY_H + r}` +
        arc(r, 0, w - r, BODY_H) +
        `H${r + b}` +
        arc(b, 1, r, BODY_H - b) +
        `V${r}` +
        arc(r, 0, 0, 0) +
        "Z",
    };
  }
  return {
    w,
    h: BODY_H + r,
    left: 0,
    d:
      `M${w} 0H0V${BODY_H + r}` +
      arc(r, 1, r, BODY_H) +
      `H${w - r - b}` +
      arc(b, 0, w - r, BODY_H - b) +
      `V${r}` +
      arc(r, 1, w, 0) +
      "Z",
  };
}

/** the rects that extend the mask past the shape's flush edges so no seam shows */
function bleedRects(align: NotchAlign, w: number, h: number): string {
  const maskW = w + 2 * MASK_BLEED;
  const maskH = h + 2 * MASK_BLEED;
  const rects = [`<rect width="${maskW}" height="${MASK_BLEED}"/>`];
  if (align === "end") {
    rects.push(
      `<rect x="${MASK_BLEED + w}" width="${MASK_BLEED}" height="${maskH}"/>`,
    );
  }
  if (align === "start") {
    rects.push(`<rect width="${MASK_BLEED}" height="${maskH}"/>`);
  }
  return rects.join("");
}

/** an inline SVG image of the notch shape, usable as a mask-image value */
function shapeMask(align: NotchAlign, d: string, w: number, h: number): string {
  const maskW = w + 2 * MASK_BLEED;
  const maskH = h + 2 * MASK_BLEED;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${maskW}" height="${maskH}">` +
    bleedRects(align, w, h) +
    `<path transform="translate(${MASK_BLEED} ${MASK_BLEED})" d="${d}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

function maskStyle(w: number, h: number, mask: string): CSSProperties {
  const size = `${w + 2 * MASK_BLEED}px ${h + 2 * MASK_BLEED}px`;
  const position = `-${MASK_BLEED}px -${MASK_BLEED}px`;
  return {
    width: w,
    height: h,
    maskImage: mask,
    WebkitMaskImage: mask,
    maskSize: size,
    WebkitMaskSize: size,
    maskPosition: position,
    WebkitMaskPosition: position,
    maskRepeat: "no-repeat",
    WebkitMaskRepeat: "no-repeat",
  };
}

export interface NotchProps {
  align: NotchAlign;
  tone?: "canvas" | "glass";
  blur?: boolean;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}

export function Notch({
  align,
  tone = "canvas",
  blur = true,
  children,
  className,
  contentClassName,
}: NotchProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [contentWidth, setContentWidth] = useState(0);

  useLayoutEffect(() => {
    const node = contentRef.current;
    if (!node) return;
    // even widths keep the centered notch symmetric
    const update = () => setContentWidth(Math.ceil(node.offsetWidth / 2) * 2);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const { w, h, left, d } = notchShape(align, contentWidth);
  const shapeStyle = maskStyle(w, h, shapeMask(align, d, w, h));

  return (
    <div
      className={cn("relative", className)}
      style={{ width: w, height: BODY_H }}
    >
      {tone === "glass" && blur && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 backdrop-blur-[2px]"
          style={shapeStyle}
        />
      )}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-0 left-0",
          tone === "canvas" ? "bg-bg-canvas" : "bg-black/35",
        )}
        style={shapeStyle}
      />
      <div
        ref={contentRef}
        className={cn(
          "absolute top-0 flex items-center gap-[2px] text-text-primary",
          align === "center" && "px-[4px]",
          align === "end" &&
            "pr-[2px] pl-[6px] [&>button:first-child]:rounded-bl-[10px]",
          align === "start" &&
            "pr-[6px] pl-[2px] [&>button:last-child]:rounded-br-[10px]",
          contentClassName,
        )}
        style={{ height: BODY_H - BOTTOM_PAD, left }}
      >
        {children}
      </div>
    </div>
  );
}

export default Notch;
