import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useLocation } from "react-router-dom";

export interface PageCoverBackdropProps {
  coverSrc: string | null;
  coverCrossOrigin?: "anonymous";
  isDark?: boolean;
  /** blur radius in px */
  blur?: number;
  /** extra darkening on top of the cover, 0..1 */
  dim?: number;
}

const FADE_MS = 380;
const CLEANUP_DELAY_MS = FADE_MS + 60;
const HIDDEN_LAYER_ID = -1;

const LUMA_SAMPLE_SIZE = 16;
const DARK_COVER_LUMA = 0.28;
const DARK_BOOST_GAIN = 5.5;
const MAX_DARK_BOOST = 2.6;

const SLICE_SIZE = 512;
const SLICE_MIN_WIDTH = 12;
const SLICE_BASE_WIDTH = 14;
const SLICE_WIDTH_SPREAD = 28;
const SLICE_EDGE_OVERLAP = 6;

const SCROLLER_SELECTOR = ".overflow-y-auto";
const IGNORED_SCROLLER_SELECTORS = ["aside", "[role='dialog']"];

const COVER_FADE =
  "linear-gradient(to bottom, rgba(0, 0, 0, 1) 0%, rgba(0, 0, 0, 0.9) 45%, rgba(0, 0, 0, 0) 100%)";
const TOP_BLUR_FADE =
  "linear-gradient(to bottom, rgba(0, 0, 0, 0.35) 0%, rgba(0, 0, 0, 0.82) 32%, rgba(0, 0, 0, 1) 65%)";

const LAYER_IMAGE_CLASS =
  "absolute inset-0 h-full w-full object-cover select-none ease-out";
const ROOT_CLASS =
  "pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[14px] select-none";
const FRAME_CLASS =
  "absolute inset-x-0 top-0 h-[50%] overflow-hidden will-change-transform";
const TOP_BLUR_CLASS = "absolute inset-0 overflow-hidden";
const DIM_CLASS = "absolute inset-0 transition-colors duration-300";
const BRIGHT_SCRIM_CLASS = "absolute inset-0 bg-bg-surface/75";

const SLICE_SCALE = 1.08;
const TOP_BLUR_MIN = 60;
const TOP_BLUR_OVERHEAD = 8;
const TOP_BLUR_SCALE = 1.16;
const BLUR_TOP_WEIGHT = 0.9;

function luminance(r: number, g: number, b: number): number {
  return (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
}

interface SquareSurface {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

function createSquareCanvas(
  size: number,
  options?: CanvasRenderingContext2DSettings,
): SquareSurface | null {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", options);
  return ctx ? { canvas, ctx } : null;
}

function sampleLuma(img: HTMLImageElement): number | null {
  if (!img.naturalWidth || !img.naturalHeight) return null;
  const surface = createSquareCanvas(LUMA_SAMPLE_SIZE, {
    willReadFrequently: true,
  });
  if (!surface) return null;
  const { ctx } = surface;
  try {
    ctx.drawImage(img, 0, 0, LUMA_SAMPLE_SIZE, LUMA_SAMPLE_SIZE);
    const { data } = ctx.getImageData(0, 0, LUMA_SAMPLE_SIZE, LUMA_SAMPLE_SIZE);
    let sum = 0;
    let samples = 0;
    for (let offset = 0; offset < data.length; offset += 4) {
      sum += luminance(data[offset]!, data[offset + 1]!, data[offset + 2]!);
      samples += 1;
    }
    return samples > 0 ? sum / samples : null;
  } catch {
    return null;
  }
}

/** deterministic 0..1 jitter for slice geometry */
function sliceJitter(strip: number, frequency: number, phase: number): number {
  const raw = Math.sin(strip * frequency + phase) * 43758.5453;
  return raw - Math.floor(raw);
}

/** cover-fit source image onto a square working canvas */
function fitSquare(img: HTMLImageElement): HTMLCanvasElement | null {
  const surface = createSquareCanvas(SLICE_SIZE);
  if (!surface) return null;
  const { canvas, ctx } = surface;
  const scale = Math.max(
    SLICE_SIZE / img.naturalWidth,
    SLICE_SIZE / img.naturalHeight,
  );
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  ctx.drawImage(img, (SLICE_SIZE - w) / 2, (SLICE_SIZE - h) / 2, w, h);
  return canvas;
}

function stripGeometry(strip: number): { width: number; shiftY: number } {
  return {
    width: Math.max(
      SLICE_MIN_WIDTH,
      Math.round(
        SLICE_BASE_WIDTH +
          sliceJitter(strip, 127.1, 311.7) * SLICE_WIDTH_SPREAD,
      ),
    ),
    shiftY: Math.round(sliceJitter(strip, 269.5, 183.3) * SLICE_SIZE),
  };
}

/** cut the square into vertical strips shifted up or down, wrapping at the edges */
function shiftSlices(source: HTMLCanvasElement): HTMLCanvasElement | null {
  const surface = createSquareCanvas(SLICE_SIZE);
  if (!surface) return null;
  const { canvas, ctx } = surface;

  for (let x = 0, strip = 0; x < SLICE_SIZE; strip += 1) {
    const { width, shiftY } = stripGeometry(strip);
    const drawWidth = Math.min(width + SLICE_EDGE_OVERLAP, SLICE_SIZE - x);
    ctx.globalAlpha = strip === 0 ? 1 : 0.82;
    ctx.drawImage(
      source,
      x,
      0,
      drawWidth,
      SLICE_SIZE,
      x,
      -shiftY,
      drawWidth,
      SLICE_SIZE,
    );
    ctx.drawImage(
      source,
      x,
      0,
      drawWidth,
      SLICE_SIZE,
      x,
      SLICE_SIZE - shiftY,
      drawWidth,
      SLICE_SIZE,
    );
    x += width;
  }
  return canvas;
}

function softenSeams(source: HTMLCanvasElement): string | null {
  const surface = createSquareCanvas(SLICE_SIZE);
  if (!surface) return null;
  const { canvas, ctx } = surface;
  // smear the strip seams softly so they blend like a shader instead of hard cuts
  ctx.filter = "blur(10px)";
  ctx.drawImage(source, -12, -12, SLICE_SIZE + 24, SLICE_SIZE + 24);
  ctx.globalAlpha = 0.5;
  ctx.filter = "blur(22px)";
  ctx.drawImage(source, -24, 0, SLICE_SIZE + 48, SLICE_SIZE);
  return canvas.toDataURL("image/jpeg", 0.9);
}

function buildSliceShiftUrl(img: HTMLImageElement): string | null {
  if (!img.naturalWidth || !img.naturalHeight) return null;
  try {
    const fitted = fitSquare(img);
    const shifted = fitted ? shiftSlices(fitted) : null;
    return shifted ? softenSeams(shifted) : null;
  } catch {
    return null;
  }
}

function isIgnoredScroller(element: HTMLElement): boolean {
  return IGNORED_SCROLLER_SELECTORS.some(
    (selector) => element.closest(selector) !== null,
  );
}

/** first page scroller that is scrolled down, else the first scrollable one */
function findActiveScroller(root: HTMLElement): HTMLElement | null {
  const candidates = root.querySelectorAll<HTMLElement>(SCROLLER_SELECTOR);
  let firstScrollable: HTMLElement | null = null;
  for (const candidate of candidates) {
    if (isIgnoredScroller(candidate)) continue;
    if (candidate.scrollTop > 0) return candidate;
    const canScroll = candidate.scrollHeight > candidate.clientHeight;
    if (canScroll && firstScrollable === null) firstScrollable = candidate;
  }
  return firstScrollable;
}

function applyScrollOffset(
  content: HTMLElement | null,
  scrollTop: number,
): void {
  if (!content) return;
  content.style.transform =
    scrollTop > 0 ? `translate3d(0, -${scrollTop}px, 0)` : "";
}

interface Layer {
  id: number;
  src: string;
}

let nextLayerId = 1;

interface CoverLayerProps {
  src: string;
  crossOrigin?: "anonymous";
  filter: string;
  scale: number;
  opacity: number;
  onLoad?: (img: HTMLImageElement) => void;
  onError?: () => void;
}

function coverLayerStyle(
  filter: string,
  scale: number,
  opacity: number,
): CSSProperties {
  return {
    filter,
    transform: `scale(${scale})`,
    opacity,
    transition: `opacity ${FADE_MS}ms ease-out`,
  };
}

function CoverLayer({
  src,
  crossOrigin,
  filter,
  scale,
  opacity,
  onLoad,
  onError,
}: CoverLayerProps) {
  return (
    <img
      src={src}
      alt=""
      crossOrigin={crossOrigin}
      draggable={false}
      decoding="async"
      onLoad={onLoad ? (event) => onLoad(event.currentTarget) : undefined}
      onError={onError}
      className={LAYER_IMAGE_CLASS}
      style={coverLayerStyle(filter, scale, opacity)}
    />
  );
}

function resolveCrossOrigin(
  layer: Layer,
  displaySrc: string,
  coverCrossOrigin: "anonymous",
  opaqueSrcs: ReadonlySet<string>,
): "anonymous" | undefined {
  const isOriginal = layer.src === displaySrc;
  if (!isOriginal || opaqueSrcs.has(layer.src)) return undefined;
  return coverCrossOrigin;
}

function layerOpacity(
  loaded: boolean,
  visibleId: number | null,
  layerId: number,
  target: number,
): number {
  if (!loaded) return 0;
  const isShown = visibleId === null || visibleId === layerId;
  return isShown ? target : 0;
}

interface LayerImageProps {
  layer: Layer;
  displaySrc: string;
  coverCrossOrigin: "anonymous";
  opaqueSrcs: ReadonlySet<string>;
  filter: string;
  scale: number;
  opacity: number;
  onLoad?: (img: HTMLImageElement) => void;
  onError?: () => void;
}

function LayerImage({
  layer,
  displaySrc,
  coverCrossOrigin,
  opaqueSrcs,
  filter,
  scale,
  opacity,
  onLoad,
  onError,
}: LayerImageProps) {
  return (
    <CoverLayer
      src={displaySrc}
      crossOrigin={resolveCrossOrigin(
        layer,
        displaySrc,
        coverCrossOrigin,
        opaqueSrcs,
      )}
      filter={filter}
      scale={scale}
      opacity={opacity}
      onLoad={onLoad}
      onError={onError}
    />
  );
}

function computeCoverTone(luma: number | null, dim: number) {
  const darkCover = luma !== null && luma < DARK_COVER_LUMA;
  const brightness =
    luma === null
      ? 1
      : darkCover
        ? Math.min(
            MAX_DARK_BOOST,
            1 + (DARK_COVER_LUMA - luma) * DARK_BOOST_GAIN,
          )
        : 1;
  return {
    brightnessLabel: brightness.toFixed(2),
    saturation: darkCover ? 175 : 135,
    effectiveDim: darkCover ? 0.06 : dim,
    // Figma node 1072:1503 uses 0.30 opacity on bright covers; boost slightly for dark covers
    layerOpacityTarget: darkCover ? 0.55 : 0.38,
  };
}

/**
 * Blurred cover behind a page. Cover changes crossfade: the previous image
 * stays underneath until the new one has loaded and faded in on top.
 */
function PageCoverBackdropComponent({
  coverSrc,
  coverCrossOrigin = "anonymous",
  isDark = true,
  blur = 56,
  dim = 0.22,
}: PageCoverBackdropProps) {
  const [stack, setStack] = useState<Layer[]>(() =>
    coverSrc ? [{ id: nextLayerId++, src: coverSrc }] : [],
  );
  const [readyIds, setReadyIds] = useState<Set<number>>(() => new Set());
  // id of the layer that is currently shown; everything else fades out
  const [shownId, setShownId] = useState<number | null>(null);
  const [averageLuma, setAverageLuma] = useState<number | null>(null);
  const [sliceBySrc, setSliceBySrc] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [opaqueKeys, setOpaqueKeys] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const cleanupTimer = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const shiftRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const latestSrcRef = useRef(coverSrc);
  latestSrcRef.current = coverSrc;
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const readyIdsRef = useRef(readyIds);
  readyIdsRef.current = readyIds;

  const clearCleanupTimer = () => {
    if (cleanupTimer.current === null) return;
    window.clearTimeout(cleanupTimer.current);
    cleanupTimer.current = null;
  };

  const armCleanup = (action: () => void) => {
    clearCleanupTimer();
    cleanupTimer.current = window.setTimeout(() => {
      cleanupTimer.current = null;
      action();
    }, CLEANUP_DELAY_MS);
  };

  // a new cover pushes a layer on top; at most two layers live at once
  useEffect(() => {
    if (!coverSrc) {
      setShownId(HIDDEN_LAYER_ID);
      armCleanup(() => {
        setStack([]);
        setReadyIds(new Set());
      });
      return;
    }
    const current = stackRef.current;
    const top = current[current.length - 1];
    if (!top || top.src !== coverSrc) {
      setStack((prev) => [
        ...prev.slice(-1),
        { id: nextLayerId++, src: coverSrc },
      ]);
      return;
    }
    if (readyIdsRef.current.has(top.id)) {
      clearCleanupTimer();
      setShownId(top.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- helpers only touch refs and setters
  }, [coverSrc]);

  useEffect(() => {
    return () => {
      if (cleanupTimer.current !== null) {
        window.clearTimeout(cleanupTimer.current);
      }
    };
  }, []);

  // When scrolling down the page, keep the backdrop at the top of the content
  // instead of letting it follow the viewport scroll down.
  useEffect(() => {
    const root = rootRef.current;
    const scrollerHost = root?.parentElement;
    if (!root || !scrollerHost) return;

    let pendingFrame = 0;

    const syncOffset = (target?: HTMLElement | null) => {
      pendingFrame = 0;
      const content = shiftRef.current;
      if (!content) return;
      const scroller =
        target instanceof HTMLElement
          ? target
          : findActiveScroller(scrollerHost);
      applyScrollOffset(content, Math.max(0, scroller?.scrollTop ?? 0));
    };

    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!scrollerHost.contains(target)) return;
      if (isIgnoredScroller(target)) return;
      if (target.scrollHeight <= target.clientHeight) return;
      if (pendingFrame) return;
      pendingFrame = requestAnimationFrame(() => syncOffset(target));
    };

    scrollerHost.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    syncOffset();

    return () => {
      scrollerHost.removeEventListener("scroll", onScroll, { capture: true });
      if (pendingFrame) cancelAnimationFrame(pendingFrame);
    };
  }, []);

  useLayoutEffect(() => {
    const scrollerHost = rootRef.current?.parentElement;
    if (!scrollerHost) return;
    const frame = requestAnimationFrame(() => {
      const active = findActiveScroller(scrollerHost);
      applyScrollOffset(shiftRef.current, Math.max(0, active?.scrollTop ?? 0));
    });
    return () => cancelAnimationFrame(frame);
  }, [location.pathname, location.search]);

  const rememberOpaque = (src: string) => {
    setOpaqueKeys((prev) => (prev.has(src) ? prev : new Set(prev).add(src)));
  };

  const onLayerLoaded = (layer: Layer, img: HTMLImageElement) => {
    setReadyIds((prev) => {
      if (prev.has(layer.id)) return prev;
      const next = new Set(prev);
      next.add(layer.id);
      return next;
    });
    const top = stackRef.current[stackRef.current.length - 1];
    const isTop = top?.id === layer.id;
    if (!isTop || latestSrcRef.current !== layer.src) return;

    setAverageLuma(sampleLuma(img));
    const shifted = buildSliceShiftUrl(img);
    if (shifted) {
      setSliceBySrc((prev) => {
        if (prev.get(layer.src) === shifted) return prev;
        return new Map(prev).set(layer.src, shifted);
      });
    }
    // the new layer fades in while the previous one fades out at the same time,
    // so the combined density stays level; the old layer is dropped only after
    // its opacity transition has finished and it is already invisible
    setShownId(layer.id);
    armCleanup(() => {
      setStack((prev) => prev.filter((entry) => entry.id === layer.id));
      setReadyIds((prev) => {
        const next = new Set<number>();
        if (prev.has(layer.id)) next.add(layer.id);
        return next;
      });
    });
  };

  const { brightnessLabel, saturation, effectiveDim, layerOpacityTarget } =
    computeCoverTone(averageLuma, dim);
  const topBlurPx = Math.max(TOP_BLUR_MIN, blur + TOP_BLUR_OVERHEAD);

  return (
    <div ref={rootRef} className={ROOT_CLASS} aria-hidden="true">
      <div
        ref={shiftRef}
        className={FRAME_CLASS}
        style={{ maskImage: COVER_FADE, WebkitMaskImage: COVER_FADE }}
      >
        {/* Base layer: softly smeared slice-shifted texture */}
        {stack.map((layer) => {
          const displaySrc = sliceBySrc.get(layer.src) ?? layer.src;
          const layerReady = readyIds.has(layer.id);
          return (
            <LayerImage
              key={`slice-${layer.id}`}
              layer={layer}
              displaySrc={displaySrc}
              coverCrossOrigin={coverCrossOrigin}
              opaqueSrcs={opaqueKeys}
              filter={`blur(16px) brightness(${brightnessLabel}) saturate(${saturation + 10}%)`}
              scale={SLICE_SCALE}
              opacity={layerOpacity(
                layerReady,
                shownId,
                layer.id,
                layerOpacityTarget * BLUR_TOP_WEIGHT,
              )}
              onLoad={(img) => {
                if (displaySrc === layer.src) onLayerLoaded(layer, img);
              }}
              onError={() => rememberOpaque(layer.src)}
            />
          );
        })}
        {/* Top layer: heavy progressive blur ON TOP of the slice shift */}
        <div
          className={TOP_BLUR_CLASS}
          style={{ maskImage: TOP_BLUR_FADE, WebkitMaskImage: TOP_BLUR_FADE }}
        >
          {stack.map((layer) => {
            const displaySrc = sliceBySrc.get(layer.src) ?? layer.src;
            const layerReady = readyIds.has(layer.id);
            return (
              <LayerImage
                key={`blur-top-${layer.id}`}
                layer={layer}
                displaySrc={displaySrc}
                coverCrossOrigin={coverCrossOrigin}
                opaqueSrcs={opaqueKeys}
                filter={`blur(${topBlurPx}px) brightness(${brightnessLabel}) saturate(${saturation}%)`}
                scale={TOP_BLUR_SCALE}
                opacity={layerOpacity(
                  layerReady,
                  shownId,
                  layer.id,
                  layerOpacityTarget,
                )}
              />
            );
          })}
        </div>
        {isDark && effectiveDim > 0 && (
          <div
            className={DIM_CLASS}
            style={{ backgroundColor: `rgba(0, 0, 0, ${effectiveDim})` }}
          />
        )}
      </div>
      {!isDark && shownId !== HIDDEN_LAYER_ID && (
        <div className={BRIGHT_SCRIM_CLASS} />
      )}
    </div>
  );
}

export const PageCoverBackdrop = memo(PageCoverBackdropComponent);
export default PageCoverBackdrop;
