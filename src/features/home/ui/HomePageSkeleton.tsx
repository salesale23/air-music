import { memo } from "react";
import { HomeSection } from "./SectionHeading";

// redesign mixes placeholder: same grid and card rhythm as DailyMixesSection
const GRID_CLASS =
  "grid grid-cols-2 gap-gutter-lg sm:grid-cols-4 lg:grid-cols-5";
const HEADING_ROW = "flex items-baseline gap-gutter-sm";
const NUMBER_BLOCK = "h-[14px] w-[18px] rounded-rd-sm";
const TITLE_BLOCK = "h-[24px] w-[180px] rounded-rd-sm";
const CARD_CLASS = "flex flex-col gap-gutter-sm";
const COVER_BLOCK = "aspect-square w-full rounded-rd-lg";
const LINE_BLOCK = "h-[12px] rounded-rd-sm";
const SHIMMER = "skeleton-shimmer bg-rd-surface-container";
const CARD_COUNT = 5;
const LINE_WIDTHS = ["w-[72%]", "w-[48%]"];

export const MixesSectionSkeleton = memo(function MixesSectionSkeleton() {
  return (
    <HomeSection first>
      <div aria-hidden="true" className="flex flex-col gap-gutter-md select-none">
        <div className={HEADING_ROW}>
          <span className={`${SHIMMER} ${NUMBER_BLOCK}`} />
          <span className={`${SHIMMER} ${TITLE_BLOCK}`} />
        </div>
        <div className={GRID_CLASS}>
          {Array.from({ length: CARD_COUNT }).map((_, i) => (
            <div key={i} className={CARD_CLASS}>
              <div className={`${SHIMMER} ${COVER_BLOCK}`} />
              <div className={CARD_CLASS}>
                {LINE_WIDTHS.map((width, j) => (
                  <span
                    key={j}
                    className={`${SHIMMER} ${LINE_BLOCK} ${width}`}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </HomeSection>
  );
});

function HomePageSkeletonComponent() {
  return <MixesSectionSkeleton />;
}

export default memo(HomePageSkeletonComponent);
