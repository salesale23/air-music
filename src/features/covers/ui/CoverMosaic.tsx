import CoverImage from "./CoverImage";
import { cn } from "@/shared/lib";

export interface CoverMosaicProps {
  /** two to four cover urls; only the first four are shown */
  urls: string[];
  title: string;
  /** responsive sizes hint passed to each cover image */
  sizes: string;
  /** extra classes for the individual cover images */
  imageClassName?: string;
  className?: string;
}

const MAX_CELLS = 4;

/**
 * A square mosaic of cover crops: up to four cells in a 2x2 grid. When exactly
 * three covers are given the first one spans both rows.
 */
export function CoverMosaic({
  urls,
  title,
  sizes,
  imageClassName,
  className,
}: CoverMosaicProps) {
  const cells = urls.slice(0, MAX_CELLS);
  const hasTallFirstCell = cells.length === 3;

  return (
    <div
      className={cn(
        "absolute inset-0 grid grid-cols-2 gap-[1.5px] bg-border-alpha-8",
        className,
      )}
    >
      {cells.map((url, index) => {
        const cellClass =
          hasTallFirstCell && index === 0
            ? "relative overflow-hidden row-span-2"
            : "relative overflow-hidden";
        return (
          <div key={index} className={cellClass}>
            <CoverImage
              src={url}
              alt={`${title} cover ${index + 1}`}
              fill
              sizes={sizes}
              className={imageClassName}
              draggable={false}
              unoptimized
            />
          </div>
        );
      })}
    </div>
  );
}

export default CoverMosaic;
