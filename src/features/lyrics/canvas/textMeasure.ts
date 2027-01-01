export interface TextMeasure {
  width: (font: string, text: string) => number;
  ascent: (font: string) => number;
  descent: (font: string) => number;
}

// Sample glyphs used to read ascent and descent metrics for a font.
const SAMPLE_TEXT = "Hg";
const CACHE_SEPARATOR = `\u0000`;

export function createTextMeasure(ctx: CanvasRenderingContext2D): TextMeasure {
  const widthCache = new Map<string, number>();
  const metricsCache = new Map<string, TextMetrics>();

  function readMetrics(font: string): TextMetrics {
    const hit = metricsCache.get(font);
    if (hit) return hit;
    ctx.font = font;
    const measured = ctx.measureText(SAMPLE_TEXT);
    metricsCache.set(font, measured);
    return measured;
  }

  function measureWidth(font: string, text: string): number {
    const cacheKey = `${font}${CACHE_SEPARATOR}${text}`;
    const hit = widthCache.get(cacheKey);
    if (hit !== undefined) return hit;
    ctx.font = font;
    const width = ctx.measureText(text).width;
    widthCache.set(cacheKey, width);
    return width;
  }

  return {
    width: measureWidth,
    ascent: (font) => readMetrics(font).fontBoundingBoxAscent,
    descent: (font) => readMetrics(font).fontBoundingBoxDescent,
  };
}
