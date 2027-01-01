import { cn } from "@/shared/lib";

/** Full-bleed artwork image used by the library shelf covers. */
export default function LibraryCoverImage({
  src,
  className,
}: {
  src: string;
  className?: string;
}) {
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      className={cn("h-full w-full select-none object-cover", className)}
    />
  );
}
