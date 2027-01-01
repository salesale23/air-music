import { memo } from "react";
import CoverImage from "@/features/covers/ui/CoverImage";
import type { CollectionPreview } from "../lib/collectionPreview";
import {
  COL_ACTIONS_CLASS,
  COL_COLUMN_CLASS,
  COL_COVER_FRAME_CLASS,
  COL_COVER_IMG_CLASS,
  COL_HERO_CLASS,
  COL_HERO_TEXT_CLASS,
  COL_META_NAME_CLASS,
  COL_PAGE_CLASS,
  COL_PANEL_CLASS,
  COL_SHIMMER_CLASS,
  COL_TOOLBAR_CLASS,
  COL_TOOLBAR_END_CLASS,
  COL_TOP_ROW_CLASS,
  COL_WASH_CLASS,
} from "./collectionRdClasses";

const TITLE_WIDTHS = [
  "w-[38%]",
  "w-[48%]",
  "w-[32%]",
  "w-[44%]",
  "w-[54%]",
  "w-[36%]",
  "w-[46%]",
  "w-[40%]",
];
const SKELETON_ROW_COUNT = 10;
const ROW_NUMBERS = Array.from(
  { length: SKELETON_ROW_COUNT },
  (_, index) => index,
);
const ROW_CLASS =
  "flex items-center justify-between gap-gutter-md px-gutter-md py-[13px]";

export interface CollectionPageSkeletonProps {
  className?: string;
  isAlbum?: boolean;
  preview?: CollectionPreview;
}

/**
 * Redesign loading state of the Album / Playlist detail screen: the rd hero,
 * toolbar and track panel as shimmer blocks. When the navigation carried a
 * preview (cover, title, subtitle) those are painted for real straight away.
 */
function CollectionPageSkeletonComponent({
  className = "",
  preview,
}: CollectionPageSkeletonProps) {
  return (
    <div
      aria-busy="true"
      className={`${COL_PAGE_CLASS} pointer-events-none select-none ${className}`}
    >
      <div aria-hidden="true" className={COL_WASH_CLASS} />
      <div className={COL_COLUMN_CLASS}>
        <div className={COL_TOP_ROW_CLASS}>
          <div className="h-9 w-[84px]" />
          <div className={`${COL_SHIMMER_CLASS} h-3 w-36`} />
        </div>

        <div className={COL_HERO_CLASS}>
          <div className={COL_COVER_FRAME_CLASS}>
            {preview?.coverUrl ? (
              <CoverImage
                src={preview.coverUrl}
                alt=""
                fill
                sizes="176px"
                className={COL_COVER_IMG_CLASS}
                draggable={false}
              />
            ) : (
              <div className="skeleton-shimmer absolute inset-0" />
            )}
          </div>
          <div className={`${COL_HERO_TEXT_CLASS} min-w-0 flex-1`}>
            <div className={`${COL_SHIMMER_CLASS} h-3 w-28`} />
            {preview?.title ? (
              <h1 className="m-0 line-clamp-2 break-words font-rd-display font-bold rd-wide text-[40px] leading-none text-rd-on-surface sm:text-rd-display-lg sm:leading-none">
                {preview.title}
              </h1>
            ) : (
              <div
                className={`${COL_SHIMMER_CLASS} h-12 w-[min(420px,70%)] rounded-rd-md`}
              />
            )}
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <div className={`${COL_SHIMMER_CLASS} h-5 w-5 rounded-full`} />
              {preview?.subtitle ? (
                <p className={COL_META_NAME_CLASS}>{preview.subtitle}</p>
              ) : (
                <div className={`${COL_SHIMMER_CLASS} h-4 w-32`} />
              )}
              <div className={`${COL_SHIMMER_CLASS} h-3 w-12`} />
              <div className={`${COL_SHIMMER_CLASS} h-3 w-20`} />
            </div>
          </div>
        </div>

        <div className={COL_TOOLBAR_CLASS}>
          <div className={COL_ACTIONS_CLASS}>
            <div className={`${COL_SHIMMER_CLASS} h-10 w-32 rounded-full`} />
            <div className={`${COL_SHIMMER_CLASS} h-10 w-10 rounded-full`} />
          </div>
          <div className={COL_TOOLBAR_END_CLASS}>
            <div
              className={`${COL_SHIMMER_CLASS} hidden h-10 w-56 rounded-full sm:block`}
            />
            <div className={`${COL_SHIMMER_CLASS} h-10 w-32 rounded-full`} />
            <div className={`${COL_SHIMMER_CLASS} h-10 w-10 rounded-full`} />
            <div
              className={`${COL_SHIMMER_CLASS} hidden h-10 w-10 rounded-full sm:block`}
            />
          </div>
        </div>

        <div className={COL_PANEL_CLASS}>
          <div className="flex flex-col">
            {ROW_NUMBERS.map((row) => (
              <div key={row} className={ROW_CLASS}>
                <div className="flex min-w-0 items-center gap-gutter-md">
                  <div className={`${COL_SHIMMER_CLASS} h-3 w-5`} />
                  <div
                    className={`${COL_SHIMMER_CLASS} h-4 ${
                      TITLE_WIDTHS[row % TITLE_WIDTHS.length]
                    }`}
                  />
                </div>
                <div className="flex items-center gap-gutter-md">
                  <div className={`${COL_SHIMMER_CLASS} h-3 w-9`} />
                  <div className={`${COL_SHIMMER_CLASS} h-5 w-5 rounded-full`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const CollectionPageSkeleton = memo(CollectionPageSkeletonComponent);
export default CollectionPageSkeleton;
