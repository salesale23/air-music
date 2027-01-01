import { memo } from "react";
import { COVER_SQUARE_CLASS } from "@/shared/ui";

/** the five placeholder tracks: title and subtitle bar widths, top to bottom */
const TRACK_ROWS = [
  { title: "w-[38%]", subtitle: "w-[20%]" },
  { title: "w-[46%]", subtitle: "w-[26%]" },
  { title: "w-[32%]", subtitle: "w-[18%]" },
  { title: "w-[42%]", subtitle: "w-[24%]" },
  { title: "w-[35%]", subtitle: "w-[22%]" },
];

const CARD_TITLES = [
  "w-[78%]",
  "w-[88%]",
  "w-[68%]",
  "w-[82%]",
  "w-[72%]",
  "w-[85%]",
];

const HERO_ACTIONS = ["w-[112px]", "w-[52px]", "w-[52px]", "w-[52px]"];
const SECTION_WIDTHS = ["w-[130px]", "w-[150px]"];
const HERO_FADE =
  "linear-gradient(to bottom, black 0%, black 35%, transparent 100%)";
const HERO_FADE_STYLE = {
  maskImage: HERO_FADE,
  WebkitMaskImage: HERO_FADE,
};

const HERO_CARD_COUNT = 6;

/** a horizontal run of release cards waiting to load */
function CardRowSkeleton({ count = 6 }: { count?: number }) {
  const slots = Array.from({ length: count }, (_, index) => index);
  return (
    <div className="flex gap-[16px] overflow-hidden pb-[10px]">
      {slots.map((slot) => (
        <div key={slot} className="w-[180px] shrink-0">
          <div className={COVER_SQUARE_CLASS}>
            <div className="skeleton-shimmer h-full w-full" />
          </div>
          <div className="mt-[8px] flex flex-col gap-1.5">
            <div
              className={`skeleton-shimmer h-[14px] ${CARD_TITLES[slot % CARD_TITLES.length]} rounded-[4px]`}
            />
            <div className="skeleton-shimmer h-[12px] w-[46px] rounded-[4px]" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** the banner, artist name, meta line and action buttons at the top of the page */
function ArtistHeroSkeleton() {
  return (
    <div className="relative flex min-h-[340px] w-full flex-col justify-end overflow-hidden">
      <div
        className="skeleton-shimmer absolute inset-0"
        style={HERO_FADE_STYLE}
      />
      <div className="relative flex flex-col px-[24px] pb-[20px]">
        <div className="skeleton-shimmer h-[44px] w-[30%] rounded-control" />
        <div className="skeleton-shimmer mt-[10px] h-[18px] w-[16%] rounded-[6px]" />
        <div className="mt-[16px] flex items-center gap-[8px]">
          {HERO_ACTIONS.map((width, index) => (
            <div
              key={index}
              className={"skeleton-shimmer h-[32px] rounded-[9px] " + width}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** the popular tracks list: heading bar over five placeholder rows */
function TrackListSkeleton() {
  return (
    <section>
      <div className="skeleton-shimmer h-[22px] w-[160px] rounded-[5px] mb-[16px]" />
      <div className="space-y-[4px]">
        {TRACK_ROWS.map((row, index) => (
          <div
            key={index}
            className="h-[52px] rounded-control px-[12px] flex items-center gap-[14px]"
          >
            <div className="skeleton-shimmer h-[14px] w-[16px] rounded-[3px]" />
            <div className="skeleton-shimmer h-[40px] w-[40px] rounded-item shrink-0" />
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <div
                className={`skeleton-shimmer h-[14px] ${row.title} rounded-[4px]`}
              />
              <div
                className={`skeleton-shimmer h-[12px] ${row.subtitle} rounded-[4px]`}
              />
            </div>
            <div className="skeleton-shimmer h-[12px] w-[36px] rounded-[4px]" />
          </div>
        ))}
      </div>
    </section>
  );
}

/** the two release rails below the tracks */
function ReleaseRailsSkeleton() {
  return (
    <>
      {SECTION_WIDTHS.map((width) => (
        <section key={width}>
          <div
            className={
              "skeleton-shimmer h-[22px] rounded-[5px] mb-[16px] " + width
            }
          />
          <CardRowSkeleton count={HERO_CARD_COUNT} />
        </section>
      ))}
    </>
  );
}

interface ArtistPageSkeletonProps {
  className?: string;
}

function ArtistPageSkeleton({ className = "" }: ArtistPageSkeletonProps) {
  return (
    <div
      className={`relative h-full w-full overflow-hidden bg-transparent select-none ${className}`}
    >
      <ArtistHeroSkeleton />

      <div className="relative z-10 px-[24px] pt-[28px]">
        <div className="flex flex-col gap-[40px]">
          <TrackListSkeleton />
          <ReleaseRailsSkeleton />
        </div>
      </div>
    </div>
  );
}

export default memo(ArtistPageSkeleton);
