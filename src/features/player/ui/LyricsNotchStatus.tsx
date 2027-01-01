import { MusicFill } from "@mingcute/react";
import { useTranslation } from "@/languages";

const iconCellClass =
  "flex h-[28px] w-[28px] items-center justify-center text-rd-on-surface-variant";

interface LyricsNotchStatusProps {
  kind: "loading" | "missing" | "instrumental";
}

export function LyricsNotchStatus({ kind }: LyricsNotchStatusProps) {
  const { t } = useTranslation();

  if (kind === "loading") {
    return (
      <span
        role="status"
        aria-label={t("common.loading")}
        className={iconCellClass}
      >
        <span className="h-[14px] w-[14px] animate-spin rounded-full border-[1.5px] border-rd-accent border-t-transparent" />
      </span>
    );
  }

  return (
    <span className="flex h-[28px] items-center gap-[4px] pr-[8px] font-sans whitespace-nowrap text-rd-on-surface-variant">
      <span className={iconCellClass}>
        <MusicFill size={16} />
      </span>
      <span className="text-[12px] leading-[16px] font-[500]">
        {kind === "missing"
          ? t("player.no_lyrics")
          : t("player.instrumental").replace(/^♪\s*/, "")}
      </span>
    </span>
  );
}
