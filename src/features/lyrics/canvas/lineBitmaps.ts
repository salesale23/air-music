export const BITMAP_PAD = 24;

// canvas and context settings for cached line bitmaps
const CANVAS_TAG = "canvas";
const CONTEXT_KIND = "2d";
const EMPTY_KEY = "";
const TEXT_ALIGN = "left";
const TEXT_BASELINE = "alphabetic";

interface Bitmap {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  key: string;
}

export type PaintLine = (ctx: CanvasRenderingContext2D, top: number) => void;

function pixelSize(width: number, height: number, dpr: number) {
  return {
    pixelWidth: Math.max(1, Math.ceil(width * dpr)),
    pixelHeight: Math.max(1, Math.ceil((height + BITMAP_PAD * 2) * dpr)),
  };
}

export class LineBitmaps {
  private readonly bitmaps = new Map<number, Bitmap>();
  private seen = new Set<number>();

  begin() {
    this.seen = new Set();
  }

  keep(index: number) {
    this.seen.add(index);
  }

  private createBitmap(index: number): Bitmap | null {
    const canvas = document.createElement(CANVAS_TAG);
    const ctx = canvas.getContext(CONTEXT_KIND);
    if (!ctx) return null;
    const bitmap: Bitmap = { canvas, ctx, key: EMPTY_KEY };
    this.bitmaps.set(index, bitmap);
    return bitmap;
  }

  get(
    index: number,
    key: string,
    width: number,
    height: number,
    dpr: number,
    paint: PaintLine,
  ): HTMLCanvasElement | null {
    this.seen.add(index);
    const { pixelWidth, pixelHeight } = pixelSize(width, height, dpr);
    let bitmap = this.bitmaps.get(index);
    if (!bitmap) {
      const created = this.createBitmap(index);
      if (!created) return null;
      bitmap = created;
    }
    const sized =
      bitmap.canvas.width === pixelWidth &&
      bitmap.canvas.height === pixelHeight;
    if (sized && bitmap.key === key) return bitmap.canvas;
    if (!sized) {
      bitmap.canvas.width = pixelWidth;
      bitmap.canvas.height = pixelHeight;
    }
    const { ctx } = bitmap;
    const logicalHeight = height + BITMAP_PAD * 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, logicalHeight);
    ctx.textAlign = TEXT_ALIGN;
    ctx.textBaseline = TEXT_BASELINE;
    paint(ctx, BITMAP_PAD);
    bitmap.key = key;
    return bitmap.canvas;
  }

  end() {
    const stale: number[] = [];
    for (const index of this.bitmaps.keys()) {
      if (!this.seen.has(index)) stale.push(index);
    }
    for (const index of stale) this.bitmaps.delete(index);
  }

  clear() {
    this.bitmaps.clear();
  }
}
