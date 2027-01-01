import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { motion } from "framer-motion";
import CoverImage from "@/features/covers/ui/CoverImage";
import { toneFromPixels } from "@/shared/lib/imageTone";

const BANNER_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

// the photo fades out into the page instead of ending on an edge
const BANNER_FADE =
  "linear-gradient(to bottom, black 0%, black 42%, transparent 100%)";

// scroll distance (px) over which the photo reaches full blur, and the scale that hides the soft edge it pulls in
const BLUR_DISTANCE = 260;
const MAX_BLUR = 14;
const BLUR_OVERSCALE = 0.06;

const FADE = { duration: 0.45, ease: BANNER_EASE };
const SCRIM_DURATION = 0.4;

const SAMPLE_SIDE = 32;
const SAMPLE_START = 0.4;
const FALLBACK_LUMINANCE = 0.35;
const NEUTRAL_LUMINANCE = 0.5;
const BRIGHT_THRESHOLD = 0.55;

const luminanceCache = new Map<string, number>();

/**
 * Samples the lower part of the photo (where the title, audience and bio sit) and returns its
 * average tone, or null when there is no canvas to read it from.
 */
function lowerTone(img: HTMLImageElement): number | null {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_SIDE;
  canvas.height = SAMPLE_SIDE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.drawImage(img, 0, 0, SAMPLE_SIDE, SAMPLE_SIDE);
  const from = Math.floor(SAMPLE_SIDE * SAMPLE_START);
  const { data } = ctx.getImageData(0, from, SAMPLE_SIDE, SAMPLE_SIDE - from);
  return toneFromPixels(data).luminance;
}

function readLuminance(url: string): Promise<number> {
  const cached = luminanceCache.get(url);
  if (cached !== undefined) return Promise.resolve(cached);

  return new Promise((resolve) => {
    const probe = new Image();
    probe.crossOrigin = "anonymous";
    probe.onload = () => {
      let tone: number | null = null;
      try {
        tone = lowerTone(probe);
      } catch {
        tone = null;
      }
      if (tone === null) {
        resolve(FALLBACK_LUMINANCE);
        return;
      }
      luminanceCache.set(url, tone);
      resolve(tone);
    };
    probe.onerror = () => resolve(FALLBACK_LUMINANCE);
    probe.src = url;
  });
}

function useBannerLuminance(imageUrl?: string): number {
  const [luminance, setLuminance] = useState<number>(() => {
    if (!imageUrl) return NEUTRAL_LUMINANCE;
    return luminanceCache.get(imageUrl) ?? FALLBACK_LUMINANCE;
  });

  useEffect(() => {
    if (!imageUrl) {
      setLuminance(NEUTRAL_LUMINANCE);
      return;
    }
    const cached = luminanceCache.get(imageUrl);
    if (cached !== undefined) {
      setLuminance(cached);
      return;
    }
    let active = true;
    void readLuminance(imageUrl).then((value) => {
      if (active) setLuminance(value);
    });
    return () => {
      active = false;
    };
  }, [imageUrl]);

  return luminance;
}

/** blur grows with the scroll offset until it reaches its cap; at rest the photo is left untouched */
function applyScrollBlur(photo: HTMLDivElement, scrollTop: number): void {
  const k = Math.min(Math.max(scrollTop / BLUR_DISTANCE, 0), 1);
  if (k <= 0) {
    photo.style.filter = "";
    photo.style.transform = "";
    return;
  }
  photo.style.filter = `blur(${(k * MAX_BLUR).toFixed(2)}px)`;
  photo.style.transform = `scale(${(1 + k * BLUR_OVERSCALE).toFixed(3)})`;
}

/** the two readability washes laid over the photo: one for the light theme, one for the dark */
function bannerScrims(bright: boolean): { light: string; dark: string } {
  const mix = (pct: number) =>
    `color-mix(in srgb, var(--bg-primary) ${pct}%, transparent)`;

  if (bright) {
    return {
      light: `linear-gradient(to top, var(--bg-primary) 0%, ${mix(56)} 42%, transparent 78%)`,
      dark: `radial-gradient(ellipse 75% 85% at 18% 82%, ${mix(65)} 0%, ${mix(25)} 52%, transparent 82%), linear-gradient(to top, var(--bg-primary) 0%, ${mix(68)} 44%, ${mix(20)} 76%, transparent 100%)`,
    };
  }
  return {
    light: `radial-gradient(ellipse 75% 85% at 18% 82%, ${mix(72)} 0%, ${mix(28)} 52%, transparent 82%), linear-gradient(to top, var(--bg-primary) 0%, ${mix(84)} 40%, ${mix(36)} 72%, transparent 100%)`,
    dark: `linear-gradient(to top, var(--bg-primary) 0%, ${mix(36)} 46%, transparent 80%)`,
  };
}

export interface ArtistBannerProps {
  imageUrl?: string;
  alt: string;
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** shown at the bottom right, across from the title (the latest release) */
  aside?: ReactNode;
  /** scroll container; the photo blurs in step with its scroll position */
  scrollRef?: RefObject<HTMLElement | null>;
}

interface ScrimProps {
  className: string;
  background: string;
  visible: boolean;
}

/** one readability wash that fades in together with the loaded photo */
function BannerScrim({ className, background, visible }: ScrimProps) {
  return (
    <motion.div
      aria-hidden
      className={className}
      initial={{ opacity: 0 }}
      animate={{ opacity: visible ? 1 : 0 }}
      transition={FADE}
      style={{ background }}
    />
  );
}

/** Artist hero: the photo across the full page width with adaptive contrast scrim for title, audience and actions. */
export default function ArtistBanner({
  imageUrl,
  alt,
  title,
  subtitle,
  actions,
  aside,
  scrollRef,
}: ArtistBannerProps) {
  const photoRef = useRef<HTMLDivElement>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const photoReady = Boolean(imageUrl && loadedUrl === imageUrl);
  const luminance = useBannerLuminance(imageUrl);
  const isBrightPhoto = luminance >= BRIGHT_THRESHOLD;
  const scrims = bannerScrims(isBrightPhoto);

  useEffect(() => {
    const scroller = scrollRef?.current;
    const photo = photoRef.current;
    if (!scroller || !photo) return;

    let frame = 0;
    const paint = () => {
      frame = 0;
      applyScrollBlur(photo, scroller.scrollTop);
    };
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(paint);
    };

    paint();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [scrollRef, imageUrl]);

  return (
    <section
      data-no-window-drag
      className="relative flex min-h-[340px] w-full min-w-0 flex-col justify-end overflow-hidden"
    >
      <div
        className={`pointer-events-none absolute inset-0 overflow-hidden ${imageUrl ? "" : "bg-bg-elevated"}`}
        style={{ maskImage: BANNER_FADE, WebkitMaskImage: BANNER_FADE }}
      >
        {imageUrl ? (
          <motion.div
            aria-hidden
            className="skeleton-shimmer absolute inset-0"
            initial={false}
            animate={{ opacity: photoReady ? 0 : 1 }}
            transition={{ duration: SCRIM_DURATION, ease: BANNER_EASE }}
          />
        ) : null}
        <motion.div
          key={imageUrl ?? "empty"}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: photoReady ? 1 : 0 }}
          transition={FADE}
        >
          <div
            ref={photoRef}
            className="absolute inset-0 will-change-[filter,transform]"
          >
            {imageUrl ? (
              <CoverImage
                src={imageUrl}
                alt={alt}
                fill
                priority
                sizes="100vw"
                onLoad={() => setLoadedUrl(imageUrl)}
                className="object-cover object-center"
                draggable={false}
              />
            ) : null}
          </div>
        </motion.div>
      </div>

      {imageUrl ? (
        <>
          <BannerScrim
            className="pointer-events-none absolute inset-0 dark:hidden"
            background={scrims.light}
            visible={photoReady}
          />
          <BannerScrim
            className="pointer-events-none absolute inset-0 hidden dark:block"
            background={scrims.dark}
            visible={photoReady}
          />
        </>
      ) : null}

      <div className="relative flex min-w-0 items-end gap-[32px] px-[24px] pb-[20px]">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-w-0">{title}</div>
          {subtitle && <div className="mt-[6px] min-w-0">{subtitle}</div>}
          {actions && (
            <div className="mt-[16px] flex items-center gap-[8px]">
              {actions}
            </div>
          )}
        </div>
        {/* gives way to the title in a narrow window */}
        {aside && (
          <div className="w-[320px] shrink-0 max-lg:hidden">{aside}</div>
        )}
      </div>
    </section>
  );
}
