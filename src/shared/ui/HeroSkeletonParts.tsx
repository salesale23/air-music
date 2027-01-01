import { cn } from "@/shared/lib/utils";

type HeroActionWidth = "52" | "120" | "140" | "205";

const WIDTH_CLASSES: Record<HeroActionWidth, string> = {
  "52": "w-[52px]",
  "120": "w-[120px]",
  "140": "w-[140px]",
  "205": "w-[205px]",
};

const BAR_CLASS = "skeleton-shimmer h-[32px] rounded-[9px]";

/**
 * Shimmer bar shaped like one hero action button: the same height and corner
 * radius as the real buttons, in one of the standard action widths.
 */
export function HeroActionSkeleton({ width }: { width: HeroActionWidth }) {
  return <div className={cn(BAR_CLASS, WIDTH_CLASSES[width])} />;
}

const PRIMARY_ACTION_WIDTHS: readonly HeroActionWidth[] = ["120", "52"];

/** Leading pair of hero buttons while loading: the main action and shuffle. */
export function HeroPrimaryActionsSkeleton() {
  return (
    <div className="flex items-center gap-[8px]">
      {PRIMARY_ACTION_WIDTHS.map((width) => (
        <HeroActionSkeleton key={width} width={width} />
      ))}
    </div>
  );
}
