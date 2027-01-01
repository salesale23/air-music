import {
  useCallback as useCb,
  useEffect as useEff,
  useLayoutEffect as useLayout,
  useRef as useBox,
  useState as useS,
} from "react";
import { cn as cx } from "@/shared/lib";
import { IMAGE_LOADING_PULSE_CLASS as PULSE_PLACEHOLDER } from "@/shared/ui/stateClasses";

export interface FadeImageProps {
  src?: string | null;
  alt?: string;
  className?: string;
  imgClassName?: string;
  skeletonClassName?: string;
  /** keep pulsing even when src is undefined (e.g. while an async avatar URL is resolving) */
  pending?: boolean;
}

const FRAME_CLASS = "relative overflow-hidden bg-fill-strong select-none";
const IMG_CLASS =
  "size-full object-cover transition-opacity duration-300 ease-out";

/** letterboxed video stills are wider than square, so they get a slight zoom to fill */
function looksWide(image: HTMLImageElement): boolean {
  return image.naturalWidth / image.naturalHeight >= 1.2;
}

/**
 * Image slot that shows a pulsing placeholder and fades in smoothly once loaded. Cached
 * images switch to the loaded state synchronously inside useLayoutEffect so nothing flickers.
 */
export function FadeImage({
  src,
  alt = "",
  className,
  imgClassName,
  skeletonClassName,
  pending = false,
}: FadeImageProps) {
  const imageRef = useBox<HTMLImageElement | null>(null);
  const [readyUrl, setReadyUrl] = useS<string | null>(null);
  const [brokenUrl, setBrokenUrl] = useS<string | null>(null);
  const [zoomedUrl, setZoomedUrl] = useS<string | null>(null);

  // effective url: empty when there is no source or the load already failed
  const displayUrl = src && brokenUrl !== src ? src : null;
  const loaded = displayUrl !== null && readyUrl === displayUrl;

  const recordLoad = useCb((image: HTMLImageElement, url: string) => {
    setReadyUrl(url);
    setZoomedUrl(looksWide(image) ? url : null);
  }, []);

  useLayout(() => {
    const el = imageRef.current;
    if (!src || el === null) return;
    if (el.complete && el.naturalWidth > 0) recordLoad(el, src);
  }, [src, recordLoad]);

  useEff(() => {
    if (!src) setReadyUrl(null);
  }, [src]);

  const showPulse = pending || (displayUrl !== null && !loaded);

  return (
    <div className={cx(FRAME_CLASS, className)}>
      {showPulse ? (
        <span
          aria-hidden
          className={cx(PULSE_PLACEHOLDER, skeletonClassName)}
        />
      ) : null}
      {displayUrl !== null ? (
        <img
          ref={imageRef}
          src={displayUrl}
          alt={alt}
          draggable={false}
          onLoad={(event) => recordLoad(event.currentTarget, displayUrl)}
          onError={() => setBrokenUrl(displayUrl)}
          className={cx(
            IMG_CLASS,
            loaded ? "opacity-100" : "opacity-0",
            zoomedUrl === displayUrl && "scale-[1.34]",
            imgClassName,
          )}
        />
      ) : null}
    </div>
  );
}
