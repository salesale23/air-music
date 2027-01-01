import type { ReactNode } from "react";
import { cn } from "@/shared/lib";

export interface IconBadgeProps {
  icon: ReactNode;
  label: string;
  size?: "sm" | "md";
  className?: string;
}

const BADGE_CLASS =
  "inline-flex shrink-0 items-center justify-center rounded-[3px] bg-fill-strong text-text-secondary";

const SIZE_CLASS: Record<NonNullable<IconBadgeProps["size"]>, string> = {
  sm: "size-[13px]",
  md: "size-[15px]",
};

export default function IconBadge({
  icon,
  label,
  size = "sm",
  className,
}: IconBadgeProps) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(BADGE_CLASS, SIZE_CLASS[size], className)}
    >
      {icon}
    </span>
  );
}
