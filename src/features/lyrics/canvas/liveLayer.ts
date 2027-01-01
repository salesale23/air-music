import { BITMAP_PAD } from "./lineBitmaps";

const CONTEXT_KIND = "2d";
const CSS_HIDDEN = "hidden";
const CSS_VISIBLE = "visible";

export interface LivePiece {
  bitmap: HTMLCanvasElement;
  top: number;
  height: number;
}

function snapToDevicePixel(
  value: number,
  dpr: number,
  round: (v: number) => number,
): number {
  return round(value * dpr) / dpr;
}

function pieceBounds(pieces: LivePiece[], dpr: number) {
  const minTop = Math.min(...pieces.map((piece) => piece.top - BITMAP_PAD));
  const maxBottom = Math.max(
    ...pieces.map((piece) => piece.top + piece.height + BITMAP_PAD),
  );
  return {
    top: snapToDevicePixel(minTop, dpr, Math.floor),
    bottom: snapToDevicePixel(maxBottom, dpr, Math.ceil),
  };
}

export class LiveLayer {
  private readonly ctx: CanvasRenderingContext2D | null;
  private shown = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext(CONTEXT_KIND);
    canvas.style.visibility = CSS_HIDDEN;
  }

  hide() {
    if (!this.shown) return;
    this.shown = false;
    this.canvas.style.visibility = CSS_HIDDEN;
  }

  private setCanvasSize(pixelWidth: number, pixelHeight: number) {
    const { canvas } = this;
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  }

  draw(pieces: LivePiece[], width: number, dpr: number) {
    const ctx = this.ctx;
    if (!ctx || pieces.length === 0) {
      this.hide();
      return;
    }
    const { top, bottom } = pieceBounds(pieces, dpr);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round((bottom - top) * dpr));
    this.setCanvasSize(pixelWidth, pixelHeight);
    const style = this.canvas.style;
    const height = `${bottom - top}px`;
    const transform = `translateY(${top}px)`;
    if (style.height !== height) style.height = height;
    if (style.transform !== transform) style.transform = transform;
    const visibleHeight = bottom - top;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, visibleHeight);
    for (const piece of pieces) {
      const offsetY = piece.top - top - BITMAP_PAD;
      ctx.drawImage(
        piece.bitmap,
        0,
        offsetY,
        piece.bitmap.width / dpr,
        piece.bitmap.height / dpr,
      );
    }
    if (!this.shown) {
      this.shown = true;
      style.visibility = CSS_VISIBLE;
    }
  }
}
