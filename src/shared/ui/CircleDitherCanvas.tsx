import { useEffect, useRef, useState } from "react";

export interface CircleDitherCanvasProps {
  src: string;
  alt?: string;
  dotSize?: number;
  gap?: number;
  edgePadding?: number;
  cornerRadius?: number;
  gridType?: "square" | "hex";
  objectFit?: "cover" | "contain";
  backgroundColor?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const DITHER_RESIZE_SETTLE_MS = 300;

const MAX_DPR = 2;
const HEX_ROW_RATIO = 0.8660254;

/** where the image lands inside the drawing box for the chosen fit */
function fitImage(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
  fit: "cover" | "contain",
) {
  const scaleX = boxW / imgW;
  const scaleY = boxH / imgH;
  const scale =
    fit === "cover" ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
  const w = imgW * scale;
  const h = imgH * scale;
  return { x: (boxW - w) / 2, y: (boxH - h) / 2, w, h };
}

/** follows the drawn area with a rounded rectangle path */
function traceRounded(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  radius: number,
): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(0, 0, w, h, radius);
    return;
  }
  const r = Math.min(radius, w / 2, h / 2);
  ctx.moveTo(r, 0);
  ctx.lineTo(w - r, 0);
  ctx.arcTo(w, 0, w, r, r);
  ctx.lineTo(w, h - r);
  ctx.arcTo(w, h, w - r, h, r);
  ctx.lineTo(r, h);
  ctx.arcTo(0, h, 0, h - r, r);
  ctx.lineTo(0, r);
  ctx.arcTo(0, 0, r, 0, r);
  ctx.closePath();
}

/** true when a dot centred at (x, y) keeps clear of the rounded window corners */
function clearOfCorners(
  x: number,
  y: number,
  w: number,
  h: number,
  corner: number,
  dotRadius: number,
): boolean {
  if (corner <= 0) return true;
  const nearLeft = x < corner;
  const nearRight = x > w - corner;
  const nearTop = y < corner;
  const nearBottom = y > h - corner;

  if ((nearLeft || nearRight) && (nearTop || nearBottom)) {
    const cx = nearLeft ? corner : w - corner;
    const cy = nearTop ? corner : h - corner;
    const dx = x - cx;
    const dy = y - cy;
    return Math.sqrt(dx * dx + dy * dy) + dotRadius <= corner;
  }
  return true;
}

export default function CircleDitherCanvas({
  src,
  alt = "Circle Dither",
  dotSize = 7,
  gap = 0.5,
  edgePadding = 1.5,
  cornerRadius = 12,
  gridType = "square",
  objectFit = "cover",
  backgroundColor = "transparent",
  className = "",
  style,
}: CircleDitherCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Load source image
  useEffect(() => {
    setLoaded(false);
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      imgRef.current = image;
      setLoaded(true);
    };
    image.src = src;
    return () => {
      image.onload = null;
    };
  }, [src]);

  // Canvas drawing effect
  useEffect(() => {
    if (!loaded) return;

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const sampler = document.createElement("canvas");
    const samplerCtx = sampler.getContext("2d", { willReadFrequently: true });
    const ctx = canvas.getContext("2d");
    if (!ctx || !samplerCtx) return;

    let viewW = 0;
    let viewH = 0;
    let pixels: Uint8ClampedArray | null = null;

    /** draws the image at canvas size and hands back its raw RGBA pixels */
    const samplePixels = (w: number, h: number): Uint8ClampedArray | null => {
      const image = imgRef.current;
      if (!image || w <= 0 || h <= 0) return null;

      sampler.width = w;
      sampler.height = h;

      const imgW = image.naturalWidth || image.width;
      const imgH = image.naturalHeight || image.height;
      if (!imgW || !imgH) return null;

      const box = fitImage(imgW, imgH, w, h, objectFit);
      samplerCtx.clearRect(0, 0, w, h);
      samplerCtx.drawImage(image, box.x, box.y, box.w, box.h);
      return samplerCtx.getImageData(0, 0, w, h).data;
    };

    const paint = () => {
      if (!pixels || viewW <= 0 || viewH <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // keep every dot inside the rounded panel shape
      if (cornerRadius > 0) {
        traceRounded(ctx, viewW, viewH, cornerRadius);
        ctx.clip();
      }

      if (backgroundColor && backgroundColor !== "transparent") {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, viewW, viewH);
      } else {
        ctx.clearRect(0, 0, viewW, viewH);
      }

      const size = Math.max(2, dotSize);
      const spacing = Math.max(0, gap);
      const dotRadius = Math.max(0.4, (size - spacing) / 2);
      const diameter = dotRadius * 2;
      const pad = Math.max(0, edgePadding);
      const hex = gridType === "hex";
      const rowHeight = hex ? size * HEX_ROW_RATIO : size;

      const cols = 1 + Math.floor((viewW - 2 * pad - diameter) / size);
      const rows = 1 + Math.floor((viewH - 2 * pad - diameter) / rowHeight);
      if (cols <= 0 || rows <= 0) {
        ctx.restore();
        return;
      }

      const gridW = (cols - 1) * size + diameter;
      const gridH = (rows - 1) * rowHeight + diameter;
      const startX = (viewW - gridW) / 2 + dotRadius;
      const startY = (viewH - gridH) / 2 + dotRadius;

      for (let row = 0; row < rows; row++) {
        const y = startY + row * rowHeight;
        const stagger = hex && row % 2 === 1 ? size / 2 : 0;

        for (let col = 0; col < cols; col++) {
          const x = startX + col * size + stagger;

          if (!clearOfCorners(x, y, viewW, viewH, cornerRadius, dotRadius)) {
            continue;
          }
          if (
            x - dotRadius < 0 ||
            x + dotRadius > viewW ||
            y - dotRadius < 0 ||
            y + dotRadius > viewH
          ) {
            continue;
          }

          const px = Math.min(viewW - 1, Math.max(0, Math.floor(x)));
          const py = Math.min(viewH - 1, Math.max(0, Math.floor(y)));
          const at = (py * viewW + px) * 4;
          if (pixels[at + 3] < 15) continue;

          ctx.beginPath();
          ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
          ctx.fillStyle = `rgb(${pixels[at]},${pixels[at + 1]},${pixels[at + 2]})`;
          ctx.fill();
        }
      }

      ctx.restore();
    };

    const surfaceSize = () => {
      const rect = container.getBoundingClientRect();
      return {
        w: Math.floor(Math.max(rect.width, window.screen?.width ?? 0)),
        h: Math.floor(Math.max(rect.height, window.screen?.height ?? 0)),
      };
    };

    const resize = () => {
      const { w, h } = surfaceSize();
      if (w <= 0 || h <= 0) return;
      if (w === viewW && h === viewH && pixels) return;

      viewW = w;
      viewH = h;

      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;

      pixels = samplePixels(w, h);
      paint();
    };

    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    const queueResize = () => {
      const { w, h } = surfaceSize();
      if (w === viewW && h === viewH) return;
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = null;
        resize();
      }, DITHER_RESIZE_SETTLE_MS);
    };

    const observer = new ResizeObserver(queueResize);
    observer.observe(container);
    resize();

    return () => {
      if (settleTimer) clearTimeout(settleTimer);
      observer.disconnect();
    };
  }, [
    loaded,
    dotSize,
    gap,
    edgePadding,
    cornerRadius,
    gridType,
    objectFit,
    backgroundColor,
  ]);

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden rounded-item select-none ${className}`}
      style={style}
      aria-label={alt}
    >
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute left-1/2 top-1/2 block max-w-none -translate-x-1/2 -translate-y-1/2"
      />
    </div>
  );
}
