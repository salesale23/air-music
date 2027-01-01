import { useEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  useBannerColor,
  type BannerColors,
} from "@/shared/hooks/useBannerColor";
import { HERO_SUBTITLE_CLASS, HeroActions } from "./EntityHero";
import {
  HeroActionSkeleton,
  HeroPrimaryActionsSkeleton,
} from "./HeroSkeletonParts";

/** the big name of a banner page, the same as on an artist's page */
export const BANNER_TITLE_CLASS =
  "font-roboto-flex-heading m-0 text-[48px] leading-[1.05] tracking-[-0.03em] text-text-primary line-clamp-1";

// the color stays solid behind the cover and name, then fades out into the page
const BANNER_MASK =
  "linear-gradient(to bottom, black 0%, black 55%, transparent 100%)";
const FADE_MS = 600;

const ARTWORK_FRAME_CLASS =
  "relative h-[140px] w-[140px] shrink-0 overflow-hidden rounded-[6px] bg-border-alpha-14";
const MASK_WRAPPER_CLASS =
  "pointer-events-none absolute inset-0 overflow-hidden";
const LAYER_BOX_CLASS = "absolute inset-0";
const LIGHT_LAYER_CLASS = "absolute inset-0 dark:hidden";
const DARK_LAYER_CLASS = "absolute inset-0 hidden dark:block";
const BANNER_ROOT_CLASS =
  "relative flex w-full min-w-0 flex-col overflow-hidden";
const BANNER_BODY_CLASS = "relative flex min-w-0 flex-col p-[24px] pb-[20px]";
const BANNER_ROW_CLASS = "flex min-w-0 items-end gap-[20px]";
const BANNER_TEXT_CLASS = "flex min-w-0 flex-1 flex-col";
const BYLINE_SLOT_CLASS = "mt-[6px] min-w-0";
const FACTS_ROW_CLASS = "mt-[8px] flex min-w-0 items-center gap-x-[6px]";
const FACTS_DOT_CLASS = "shrink-0 text-label text-text-secondary select-none";
const TAGS_ROW_CLASS =
  "mt-[10px] flex min-w-0 flex-wrap items-center gap-[6px]";
const ACTIONS_SLOT_CLASS = "mt-[16px]";
const SKELETON_ROOT_CLASS = "relative flex w-full flex-col overflow-hidden";
const SKELETON_BODY_CLASS = "relative flex flex-col p-[24px] pb-[20px]";
const TITLE_BAR_CLASS = "skeleton-shimmer h-[44px] w-[40%] rounded-control";
const SKELETON_SUBTITLE_ROW_CLASS =
  "mt-[8px] flex min-w-0 items-center gap-x-[10px]";
const SUBTITLE_BAR_CLASS =
  "skeleton-shimmer h-[18px] w-[120px] shrink-0 rounded-[6px]";
const META_BAR_CLASS =
  "skeleton-shimmer h-[14px] w-[160px] shrink-0 rounded-[5px]";
const SKELETON_ACTIONS_ROW_CLASS =
  "mt-[16px] flex items-center justify-between gap-[12px]";
const SKELETON_ACTION_GROUP_CLASS = "flex items-center gap-[8px]";
const SHIMMER_FILL_CLASS = "skeleton-shimmer h-full w-full";
const SHIMMER_PLACEHOLDER_CLASS = "skeleton-shimmer absolute inset-0";

/**
 * The cover's color across the banner, faded in once read. Dark theme: a deep fill darkening a
 * little toward the bottom, under light text. Light theme: a pale tint of the same hue, lightening
 * toward the bottom, so the dark name stays readable.
 */
function BannerGradient({
  colorSource,
  placeholder,
}: {
  colorSource?: string;
  placeholder?: ReactNode;
}) {
  const colors = useBannerColor(colorSource);
  const [layers, setLayers] = useState<{ id: number; colors: BannerColors }[]>(
    [],
  );
  const counter = useRef(0);

  useEffect(() => {
    if (!colors) return;
    const pushLayer = () =>
      setLayers((current) =>
        current.at(-1)?.colors === colors
          ? current
          : [...current.slice(-1), { id: (counter.current += 1), colors }],
      );
    pushLayer();
    const timer = window.setTimeout(
      () => setLayers((current) => current.slice(-1)),
      FADE_MS + 100,
    );
    return () => window.clearTimeout(timer);
  }, [colors]);

  return (
    <div
      className={MASK_WRAPPER_CLASS}
      style={{ maskImage: BANNER_MASK, WebkitMaskImage: BANNER_MASK }}
    >
      {layers.length === 0 && placeholder}
      {layers.map((layer) => (
        <motion.div
          key={layer.id}
          className={LAYER_BOX_CLASS}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: FADE_MS / 1000, ease: "easeOut" }}
        >
          <div
            className={LIGHT_LAYER_CLASS}
            style={{
              background: `linear-gradient(to bottom, rgba(255, 255, 255, 0) 0%, rgba(255, 255, 255, 0.3) 100%), ${layer.colors.light}`,
            }}
          />
          <div
            className={DARK_LAYER_CLASS}
            style={{
              background: `linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.4) 100%), ${layer.colors.dark}`,
            }}
          />
        </motion.div>
      ))}
    </div>
  );
}

export interface CoverBannerProps {
  /** the square cover above the name */
  artwork?: ReactNode;
  /** the image whose colors make the banner's gradient */
  colorSource?: string;
  title: ReactNode;
  byline?: ReactNode;
  subtitle?: ReactNode;
  meta?: ReactNode;
  /** a row of small labels under the facts (playlist genres) */
  tags?: ReactNode;
  actions?: ReactNode;
  trailingActions?: ReactNode;
}

/** Album and playlist hero: a gradient of the cover's colors, the cover, the name and actions. */
export function CoverBanner({
  artwork,
  colorSource,
  title,
  byline,
  subtitle,
  meta,
  tags,
  actions,
  trailingActions,
}: CoverBannerProps) {
  const hasFacts = Boolean(subtitle || meta);
  return (
    <section data-no-window-drag className={BANNER_ROOT_CLASS}>
      <BannerGradient colorSource={colorSource} />

      <div className={BANNER_BODY_CLASS}>
        <div className={BANNER_ROW_CLASS}>
          {artwork && <div className={ARTWORK_FRAME_CLASS}>{artwork}</div>}
          <div className={BANNER_TEXT_CLASS}>
            <div className="min-w-0">{title}</div>
            {byline && <div className={BYLINE_SLOT_CLASS}>{byline}</div>}
            {hasFacts && (
              // the artist and the facts share one line: "Artist · 2026 · 7 tracks · 13 min";
              // a long name gives way, the facts stay whole
              <div className={FACTS_ROW_CLASS}>
                {subtitle && <div className="min-w-0 shrink">{subtitle}</div>}
                {subtitle && meta && (
                  <span aria-hidden className={FACTS_DOT_CLASS}>
                    ·
                  </span>
                )}
                {meta && <div className="shrink-0">{meta}</div>}
              </div>
            )}
            {tags && <div className={TAGS_ROW_CLASS}>{tags}</div>}
          </div>
        </div>

        <HeroActions
          actions={actions}
          trailingActions={trailingActions}
          className={ACTIONS_SLOT_CLASS}
        />
      </div>
    </section>
  );
}

export interface CoverBannerSkeletonProps {
  artwork?: ReactNode;
  colorSource?: string;
  title?: string;
  subtitle?: string;
}

/** CoverBanner while the page loads; a preview fills in what is already known. */
export function CoverBannerSkeleton({
  artwork,
  colorSource,
  title,
  subtitle,
}: CoverBannerSkeletonProps = {}) {
  const hasPreviewSubtitle = Boolean(title && subtitle);
  return (
    <div className={SKELETON_ROOT_CLASS}>
      <BannerGradient
        colorSource={colorSource}
        placeholder={<div className={SHIMMER_PLACEHOLDER_CLASS} />}
      />

      <div className={SKELETON_BODY_CLASS}>
        <div className={BANNER_ROW_CLASS}>
          <div className={ARTWORK_FRAME_CLASS}>
            {artwork ?? <div className={SHIMMER_FILL_CLASS} />}
          </div>
          <div className={BANNER_TEXT_CLASS}>
            {title ? (
              <h1 className={BANNER_TITLE_CLASS}>{title}</h1>
            ) : (
              <div className={TITLE_BAR_CLASS} />
            )}
            <div className={SKELETON_SUBTITLE_ROW_CLASS}>
              {hasPreviewSubtitle ? (
                <p className={`${HERO_SUBTITLE_CLASS} min-w-0 shrink`}>
                  {subtitle}
                </p>
              ) : (
                <div className={SUBTITLE_BAR_CLASS} />
              )}
              <div className={META_BAR_CLASS} />
            </div>
          </div>
        </div>

        <div className={SKELETON_ACTIONS_ROW_CLASS}>
          <HeroPrimaryActionsSkeleton />
          <div className={SKELETON_ACTION_GROUP_CLASS}>
            <HeroActionSkeleton width="205" />
            <HeroActionSkeleton width="140" />
            <HeroActionSkeleton width="52" />
          </div>
        </div>
      </div>
    </div>
  );
}

export default CoverBanner;
