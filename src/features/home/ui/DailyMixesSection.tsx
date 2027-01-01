import { memo } from "react";
import { useTranslation } from "@/languages";
import type { DailyMix } from "../hooks/useDailyMixes";
import DailyMixCard from "./DailyMixCard";
import SectionHeading, { HomeSection } from "./SectionHeading";

export interface DailyMixesSectionProps {
  mixes: DailyMix[];
  /** Two-digit section number from the home page. */
  number: string;
  first?: boolean;
}

const GRID_CLASS =
  "grid grid-cols-2 gap-gutter-lg sm:grid-cols-4 lg:grid-cols-5";

function DailyMixesSection({ mixes, number, first }: DailyMixesSectionProps) {
  const { t } = useTranslation();

  if (mixes.length === 0) return null;

  return (
    <HomeSection first={first}>
      <SectionHeading number={number} title={t("home.dailyMixes")} />
      <div className={GRID_CLASS}>
        {mixes.map((mix, index) => (
          <DailyMixCard key={`daily-mix-${mix.id}-${index}`} mix={mix} />
        ))}
      </div>
    </HomeSection>
  );
}

export default memo(DailyMixesSection);
