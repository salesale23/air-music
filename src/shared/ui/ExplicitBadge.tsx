import { useTranslation } from "@/languages";

export interface ExplicitBadgeProps {
  size?: "sm" | "md" | "lg";
  /** "default" sits on cards and rows; "onDark" sits on cover art in the fullscreen player. */
  tone?: "default" | "onDark";
  className?: string;
}

const SIZE_PARTS: Record<
  NonNullable<ExplicitBadgeProps["size"]>,
  { dim: string; glyph: number }
> = {
  sm: { dim: "h-[13px] w-[13px]", glyph: 8 },
  md: { dim: "h-[15px] w-[15px]", glyph: 9 },
  lg: { dim: "h-[18px] w-[18px]", glyph: 10 },
};

const TONE_PARTS: Record<NonNullable<ExplicitBadgeProps["tone"]>, string> = {
  default: "rounded-[3px] bg-fill-strong text-text-secondary",
  onDark: "rounded-[5px] bg-white/70 text-black/80",
};

export function ExplicitBadge({
  size = "sm",
  tone = "default",
  className = "",
}: ExplicitBadgeProps) {
  const { t } = useTranslation();
  const { dim, glyph } = SIZE_PARTS[size];

  // the E is a path, not text, so font metrics can't push it off-centre
  return (
    <span
      aria-label={t("badges.explicit")}
      className={`inline-flex shrink-0 ${dim} items-center justify-center ${TONE_PARTS[tone]} ${className}`}
    >
      <svg width={glyph} height={glyph} viewBox="0 0 10 10" aria-hidden>
        <path
          d="M2.2 1H7.8V2.4H3.8V4.3H7.2V5.7H3.8V7.6H7.8V9H2.2Z"
          fill="currentColor"
        />
      </svg>
    </span>
  );
}

export default ExplicitBadge;
