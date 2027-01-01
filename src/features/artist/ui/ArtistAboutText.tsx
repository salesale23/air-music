import { useTranslation } from "@/languages";

interface ArtistAboutTextProps {
  description: string;
  onShowAll: () => void;
}

/** bio text arrives with light markdown and run-together credits; these are the clean-ups, in order */
const BIO_CLEANUPS: [RegExp, string][] = [
  [/(Дискография)(Официальный)/g, "$1\n\n$2"],
  [
    /(сайт|ВКонтакте|канал|#\d|TikTok)(Официальный|Сообщество|Страница|Телеграм|YouTube|TikTok|Twitch)/g,
    "$1, $2",
  ],
  [/\[([^\]]+)\]\([^)]+\)/g, "$1"],
  [/\*\*([^*]+)\*\*/g, "$1"],
  [/\*([^*]+)\*/g, "$1"],
  [/^•\s*/gm, ""],
];

function stripMarkdown(text: string): string {
  let clean = text;
  for (const [pattern, replacement] of BIO_CLEANUPS) {
    clean = clean.replace(pattern, replacement);
  }
  return clean.trim();
}

export default function ArtistAboutText({
  description,
  onShowAll,
}: ArtistAboutTextProps) {
  const { t } = useTranslation();
  const hasMore = description.length > 120;

  return (
    <div className="mt-[6px] flex max-w-[560px] flex-col items-start gap-[2px]">
      <p className="m-0 line-clamp-2 text-body leading-[1.5] font-[400] text-text-secondary select-text">
        {stripMarkdown(description)}
      </p>
      {hasMore ? (
        <button
          type="button"
          onClick={onShowAll}
          className="cursor-pointer border-0 bg-transparent p-0 text-caption font-[500] text-text-tertiary transition-colors hover:text-text-primary"
        >
          {t("artist.show_all")}
        </button>
      ) : null}
    </div>
  );
}
