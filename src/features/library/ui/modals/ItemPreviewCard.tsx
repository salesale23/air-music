import CoverImage from "@/features/covers/ui/CoverImage";

export interface ItemPreviewCardProps {
  title: string;
  subtitle?: string;
  coverUrl?: string;
  /** artist rows get a round avatar */
  round?: boolean;
  /** extra classes for the subtitle line */
  subtitleClassName?: string;
}

/** The target-item card shown above the actions in the library confirm dialogs. */
export function ItemPreviewCard({
  title,
  subtitle,
  coverUrl,
  round = false,
  subtitleClassName = "capitalize",
}: ItemPreviewCardProps) {
  return (
    <div className="flex items-center gap-[14px] p-[10px] rounded-[14px] bg-fill mb-[20px]">
      <div
        className={`relative h-[52px] w-[52px] shrink-0 overflow-hidden ${
          round ? "rounded-full" : "rounded-control"
        } bg-border-alpha-14`}
      >
        {coverUrl && (
          <CoverImage
            src={coverUrl}
            alt={title}
            fill
            sizes="52px"
            className="object-cover"
            unoptimized
          />
        )}
      </div>
      <div className="flex flex-col min-w-0 gap-[2px]">
        <span className="text-label font-[500] text-text-primary truncate">
          {title}
        </span>
        <span className={`text-caption text-text-tertiary ${subtitleClassName}`}>
          {subtitle}
        </span>
      </div>
    </div>
  );
}
