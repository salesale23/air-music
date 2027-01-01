import * as react from "react";
import { isCoverReady as coverReady } from "../lib/coverArt";

const { useState, useRef, useEffect, useLayoutEffect, useCallback } = react;

type PlaceholderMode = "blur" | "empty";
type CorsMode = "anonymous" | "use-credentials" | "";

type ImageModel = Omit<
  react.ImgHTMLAttributes<HTMLImageElement>,
  "src" | "placeholder"
> & {
  src: string | { src: string };
  alt?: string;
  width?: number | string;
  height?: number | string;
  fill?: boolean;
  priority?: boolean;
  placeholder?: PlaceholderMode;
  blurDataURL?: string;
  fallbackSrc?: string;
  unoptimized?: boolean;
  crossOrigin?: CorsMode;
  autoCropLetterbox?: boolean | undefined;
};

export type ImageProps = ImageModel;

const LETTERBOX_RATIO = 1.2;
const LETTERBOX_SCALE = "scale(1.34)";
const SKELETON_CLASS = "absolute inset-0 pointer-events-none bg-bg-panel";
const ORIGIN = "center center";

const sizeToCss = (value: number | string | undefined): string | undefined => {
  if (value === undefined) return undefined;
  return typeof value === "number" ? `${value}px` : value;
};

const containerStyleFor = (
  fill: boolean,
  width: number | string | undefined,
  height: number | string | undefined,
): react.CSSProperties => {
  if (fill) {
    return {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      width: "100%",
      height: "100%",
    };
  }
  return {
    position: "relative",
    display: "inline-block",
    width: sizeToCss(width),
    height: sizeToCss(height),
  };
};

const imageStyleFor = (
  fill: boolean,
  width: number | string | undefined,
  height: number | string | undefined,
  loaded: boolean,
  instant: boolean,
  letterboxed: boolean,
  style: react.CSSProperties | undefined,
): react.CSSProperties => {
  const transforms = [
    letterboxed ? LETTERBOX_SCALE : undefined,
    style?.transform,
  ].filter(Boolean);
  const transition =
    style?.transition ??
    (instant
      ? "filter 0.3s ease-out"
      : "opacity 0.22s ease-in-out, filter 0.3s ease-out");

  return {
    width: fill ? "100%" : sizeToCss(width),
    height: fill ? "100%" : sizeToCss(height),
    opacity: loaded ? 1 : 0,
    transformOrigin: ORIGIN,
    transition,
    ...style,
    ...(transforms.length > 0 ? { transform: transforms.join(" ") } : {}),
  };
};

// image element with smooth fade-in and cropping for letterboxed thumbnails
const AppImage = ({
  src,
  alt = "",
  width,
  height,
  fill = false,
  priority = false,
  placeholder: _ph,
  blurDataURL: _blur,
  fallbackSrc,
  crossOrigin: crossOriginAttr,
  autoCropLetterbox: cropLetterbox = true,
  className = "",
  style,
  onLoad,
  onError,
  draggable = false,
  ...rest
}: ImageModel) => {
  const sourceUrl = typeof src === "string" ? src : (src?.src ?? "");
  const [shownSrc, setShownSrc] = useState(sourceUrl);
  const [loaded, setLoaded] = useState(() => coverReady(sourceUrl));
  const [instant, setInstant] = useState(loaded);
  const syncedRef = useRef(sourceUrl);
  const [letterboxed, setLetterboxed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const doneSrcRef = useRef<string | null>(null);
  const badSrcRef = useRef<string | null>(null);

  const inspectLetterbox = useCallback(
    (img: HTMLImageElement) => {
      if (!cropLetterbox) {
        setLetterboxed(false);
        return;
      }
      if (img.naturalWidth <= 0 || img.naturalHeight <= 0) return;
      // Square artwork sits near 1.0 (0.9 to 1.1); letterboxed video thumbnails
      // (for example 480x360 or 640x480) are 4:3 with 16:9 content between black bars.
      // Anything at 1.2 or wider gets cropped to fill the square container.
      setLetterboxed(img.naturalWidth / img.naturalHeight >= LETTERBOX_RATIO);
    },
    [cropLetterbox],
  );

  // Re-sync local state whenever the src prop changes
  useEffect(() => {
    if (syncedRef.current === sourceUrl) return;
    syncedRef.current = sourceUrl;
    const alreadyReady = coverReady(sourceUrl);
    setShownSrc(sourceUrl);
    setLoaded(alreadyReady);
    setInstant(alreadyReady);
    setLetterboxed(false);
    doneSrcRef.current = null;
    badSrcRef.current = null;
  }, [sourceUrl]);

  // Already complete, for example from the browser or service worker cache
  useLayoutEffect(() => {
    const img = imageRef.current;
    if (!img?.complete || img.naturalWidth <= 0) return;
    inspectLetterbox(img);
    setInstant(true);
    setLoaded(true);
    if (doneSrcRef.current === shownSrc) return;
    doneSrcRef.current = shownSrc;
    onLoad?.({
      currentTarget: img,
      target: img,
    } as unknown as react.SyntheticEvent<HTMLImageElement, Event>);
  }, [shownSrc, inspectLetterbox, onLoad]);

  const onImgLoad = (event: react.SyntheticEvent<HTMLImageElement, Event>) => {
    inspectLetterbox(event.currentTarget);
    setLoaded(true);
    if (doneSrcRef.current === shownSrc) return;
    doneSrcRef.current = shownSrc;
    onLoad?.(event);
  };

  const onImgError = (event: react.SyntheticEvent<HTMLImageElement, Event>) => {
    badSrcRef.current = shownSrc;
    if (fallbackSrc && shownSrc !== fallbackSrc) {
      setShownSrc(fallbackSrc);
      return;
    }
    onError?.(event);
  };

  const hasError = Boolean(shownSrc) && badSrcRef.current === shownSrc;
  const showSkeleton = Boolean(shownSrc) && !loaded && !hasError;
  const hasSource = Boolean(shownSrc);
  const containerClassName = fill
    ? "relative overflow-hidden w-full h-full"
    : "relative overflow-hidden";
  const imgClassName = fill
    ? `absolute inset-0 w-full h-full object-cover ${className}`
    : `object-cover ${className}`;
  const loadingAttr = priority ? "eager" : "lazy";
  const decodingAttr = priority ? "auto" : "async";

  return (
    <div
      className={containerClassName}
      style={containerStyleFor(fill, width, height)}
    >
      {/* skeleton placeholder shown while loading */}
      {showSkeleton && <div aria-hidden="true" className={SKELETON_CLASS} />}

      {/* Actual Image */}
      {hasSource && (
        <img
          ref={imageRef}
          src={shownSrc}
          alt={alt}
          crossOrigin={crossOriginAttr}
          loading={loadingAttr}
          decoding={decodingAttr}
          draggable={draggable}
          onLoad={onImgLoad}
          onError={onImgError}
          className={imgClassName}
          style={imageStyleFor(
            fill,
            width,
            height,
            loaded,
            instant,
            letterboxed,
            style,
          )}
          {...rest}
        />
      )}
    </div>
  );
};

export default AppImage;
