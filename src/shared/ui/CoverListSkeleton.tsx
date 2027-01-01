import type { ReactNode } from "react";
import { ROW_MAIN_CLASS } from "./cardClasses";
import { CoverBannerSkeleton } from "./CoverBanner";

export interface CoverListSkeletonProps {
  className?: string;
  colorSource?: string;
  artwork?: ReactNode;
  title?: string;
  subtitle?: string;
  /** widths cycled through the placeholder title lines */
  titleWidths: readonly string[];
  /** widths cycled through the placeholder subtitle lines */
  artistWidths: readonly string[];
  /** album placeholder: a small shimmer glyph instead of a square cover block */
  albumPlaceholders?: boolean;
}

/**
 * Loading state for entity pages with a cover banner and a song list: the
 * banner skeleton on top of ten placeholder rows.
 */
export function CoverListSkeleton({
  className = "",
  colorSource,
  artwork,
  title,
  subtitle,
  titleWidths,
  artistWidths,
  albumPlaceholders = false,
}: CoverListSkeletonProps) {
  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-transparent select-none ${className}`}
    >
      <div className="relative z-10 flex flex-col gap-[20px] h-full w-full min-h-0 box-border">
        <div className="shrink-0">
          <CoverBannerSkeleton
            colorSource={colorSource}
            artwork={artwork}
            title={title}
            subtitle={subtitle}
          />
        </div>

        <div className="min-w-0 flex-1 min-h-0 overflow-hidden mx-[24px] mb-[8px] rounded-[14px] bg-border-alpha-14">
          <div className="flex flex-col">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center justify-between rounded-control p-[8px] h-[64px]"
              >
                <div className={ROW_MAIN_CLASS}>
                  {albumPlaceholders ? (
                    <div className="flex h-[48px] w-[48px] shrink-0 items-center justify-center">
                      <div className="skeleton-shimmer h-[14px] w-[18px] rounded-[3px]" />
                    </div>
                  ) : (
                    <div className="skeleton-shimmer h-[48px] w-[48px] shrink-0 rounded-control" />
                  )}

                  <div className="min-w-0 flex flex-col gap-[6px] flex-1">
                    <div
                      className={`skeleton-shimmer h-[15px] ${titleWidths[i % titleWidths.length]} rounded-[4px]`}
                    />
                    <div
                      className={`skeleton-shimmer h-[13px] ${artistWidths[i % artistWidths.length]} rounded-[4px]`}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-[16px] pr-[8px]">
                  <div className="skeleton-shimmer h-[13px] w-[36px] rounded-[4px]" />
                  <div className="skeleton-shimmer h-[32px] w-[32px] rounded-control" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CoverListSkeleton;
