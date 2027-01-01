import type { ReactNode } from "react";
import PlayIcon from "@/shared/ui/PlayIcon";
import { LuShuffle } from "react-icons/lu";
import { useTranslation } from "@/languages";
import {
  EntityHero,
  HERO_BUTTON_CLASS,
  HeroMeta,
  HERO_GLASS_BUTTON_CLASS,
  HeroSubtitle,
  HERO_TITLE_CLASS,
} from "@/shared/ui";
import Button from "@/shared/ui/Button";

export interface SongCollectionHeroProps {
  cover: ReactNode;
  title: string;
  subtitle: string;
  songCount: number;
  /** extra fact next to the song count (total length, storage size...) */
  extraMeta?: ReactNode;
  empty: boolean;
  onPlayAll: () => void;
  onShuffle: () => void;
  search: ReactNode;
  sort: ReactNode;
  /** extra glass buttons after search and sort */
  trailing?: ReactNode;
}

/**
 * Hero strip of the song pages (local files, saved songs, cached songs): cover,
 * title, subtitle, song count, Play all and shuffle, with the search field and
 * sort menu on the right.
 */
export function SongCollectionHero({
  cover,
  title,
  subtitle,
  songCount,
  extraMeta,
  empty,
  onPlayAll,
  onShuffle,
  search,
  sort,
  trailing,
}: SongCollectionHeroProps) {
  const { t } = useTranslation();

  return (
    <EntityHero
      cover={cover}
      title={<h1 className={HERO_TITLE_CLASS}>{title}</h1>}
      subtitle={<HeroSubtitle text={subtitle} />}
      meta={
        <HeroMeta
          items={[t("common.songs", { count: songCount }), extraMeta]}
        />
      }
      actions={
        <>
          <Button
            variant="primary"
            onClick={onPlayAll}
            disabled={empty}
            className={`${HERO_BUTTON_CLASS} px-[22px]`}
          >
            <PlayIcon size={16} />
            <span>{t("common.play_all")}</span>
          </Button>
          <Button
            variant="secondary"
            onClick={onShuffle}
            disabled={empty}
            className={`${HERO_BUTTON_CLASS} ${HERO_GLASS_BUTTON_CLASS} !w-[52px] !p-0 text-text-primary`}
            title={t("common.shuffle")}
          >
            <LuShuffle size={18} />
          </Button>
        </>
      }
      trailingActions={
        <>
          {search}
          {sort}
          {trailing}
        </>
      }
    />
  );
}

export default SongCollectionHero;
