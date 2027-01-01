import { useState } from "react";
import PopularTracksSection from "./PopularTracksSection";
import DailyMixesSection from "./DailyMixesSection";
import MyWaveHero from "./MyWaveHero";
import TrackRowList from "./TrackRowList";
import TrendingCards from "./TrendingCards";
import { MixesSectionSkeleton } from "./HomePageSkeleton";
import { useCurrentlyTrending } from "../hooks/usePopularTracks";
import { useListeningNow } from "../hooks/useListeningNow";
import { useRecentlyPlayed } from "../hooks/useRecentlyPlayed";
import { useDailyMixes } from "../hooks/useDailyMixes";
import { useHomeFeed } from "../hooks/useHomeFeed";
import { useMostSaved, usePopularAlbums } from "../hooks/useExploreCollections";
import { useTranslation } from "@/languages";
import { PAGE_SCROLL_CLASS, RetryButton, Reveal } from "@/shared/ui";
import { playerEngine } from "@/features/player";
import { useModalStore } from "@/features/library";
import { HistoryNavIsland } from "@/widgets/header/ui/HistoryNavIsland";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import type { Track } from "@/shared/types";

// redesign home: ambient wash, history + search row, hero, numbered editorial sections
const PAGE_CLASS =
  PAGE_SCROLL_CLASS + " relative isolate font-rd-display text-rd-on-surface";
const WASH_CLASS =
  "rd-wash pointer-events-none absolute inset-x-0 top-0 z-0 h-[620px]";
const FEED_COLUMN_CLASS =
  "relative z-10 mx-auto flex w-full max-w-7xl flex-col gap-gutter-xl px-4 pb-40 pt-gutter-md sm:px-6 lg:px-8";
const TOP_ROW_CLASS = "flex items-center justify-between gap-gutter-md";
const HISTORY_WRAP_CLASS = "flex shrink-0 items-center gap-gutter-xs";
const SEARCH_PILL_CLASS =
  "flex w-full max-w-md min-w-0 cursor-pointer items-center gap-gutter-sm rounded-full border border-rd-outline-variant bg-rd-surface-low px-gutter-md py-2 text-left font-rd-display text-rd-body-md text-rd-on-surface-variant transition-colors duration-150 hover:border-rd-accent hover:text-rd-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-rd-accent";
const SEARCH_PILL_ICON_CLASS = "shrink-0";
const SEARCH_PILL_TEXT_CLASS = "truncate";
const SECTIONS_STACK_CLASS = "flex flex-col gap-gutter-xl";
const FAILURE_PANEL_CLASS =
  "flex min-h-[50vh] w-full flex-col items-center justify-center gap-2 px-6 text-center";
const FAILURE_TITLE_CLASS =
  "font-rd-display rd-wide text-rd-headline-md text-rd-on-surface";
const FAILURE_BODY_CLASS = "font-rd-display text-rd-body-md text-rd-on-surface-variant";
const FEED_MAX_TRACKS = 9;

export default function HomePage() {
  const [attempt, setAttempt] = useState(0);
  return <HomeFeed key={attempt} onRetry={() => setAttempt((n) => n + 1)} />;
}

function HomeFeed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const searchOpen = useModalStore((s) => s.searchOpen);
  const toggleSearch = useModalStore((s) => s.toggleSearch);

  const listeningQuery = useListeningNow();
  const feedQuery = useHomeFeed();
  const trendingQuery = useCurrentlyTrending(20);
  const recentQuery = useRecentlyPlayed(20);
  const albumsQuery = usePopularAlbums();
  const savedQuery = useMostSaved();
  const mixesQuery = useDailyMixes();

  const listeningNow = listeningQuery.tracks;
  const feedSections = feedQuery.sections;
  const currentlyTrending = trendingQuery.data;
  const recentlyPlayed = recentQuery.data;
  const popularAlbums = albumsQuery.items;
  const mostSaved = savedQuery.items;
  const dailyMixes = mixesQuery.data;

  const hasMixes = dailyMixes.length > 0;
  const mixesLoading = mixesQuery.isLoading;

  // progressive paint: the shell (and hero) render immediately; each section
  // shows its own skeleton only until ITS data lands. One slow feed must
  // never block the whole page.
  const anyData =
    hasMixes ||
    popularAlbums.length > 0 ||
    listeningNow.length > 0 ||
    Boolean(recentlyPlayed?.length) ||
    Boolean(currentlyTrending?.length) ||
    mostSaved.length > 0 ||
    feedSections.some((section) => section.tracks.length > 0);
  const loadingFlags = [
    mixesQuery.isLoading,
    listeningQuery.isLoading,
    feedQuery.isLoading,
    trendingQuery.isLoading,
    recentQuery.isLoading,
    albumsQuery.isLoading,
    savedQuery.isLoading,
  ];
  const allSettled = loadingFlags.every((flag) => !flag);
  const showFailure = allSettled && !anyData;

  const feedTracks = feedSections.filter(
    (section) => section.tracks.length > 0,
  );
  // the feed's own "On repeat worldwide" section wins; the fallback list only
  // fills in when the feed did not send one
  const hasFeedRepeats = feedTracks.some(
    (section) => section.titleKey === "home.whatEveryonesOn",
  );
  const fallbackRepeats = hasFeedRepeats
    ? []
    : listeningNow.slice(0, FEED_MAX_TRACKS);

  let sectionCounter = 0;
  let firstPending = !hasMixes;
  const nextNumber = () => {
    sectionCounter += 1;
    return String(sectionCounter).padStart(2, "0");
  };
  const takeFirst = () => {
    const isFirst = firstPending;
    firstPending = false;
    return isFirst;
  };

  const playList = (tracks: Track[], listTitle: string) => {
    const first = tracks[0];
    if (!first) return;
    void playerEngine.playTrack(first, tracks, listTitle, first.coverUrl);
  };
  const startRadio = (track: Track) => {
    void playerEngine.startRadioStation(track);
  };

  const searchLabel = t("search.placeholder");

  return (
    <div className={PAGE_CLASS}>
      <div aria-hidden="true" className={WASH_CLASS} />
      <div className={FEED_COLUMN_CLASS}>
        <div className={TOP_ROW_CLASS}>
          <div className={HISTORY_WRAP_CLASS}>
            <HistoryNavIsland />
          </div>
          <button
            type="button"
            onClick={toggleSearch}
            aria-label={searchLabel}
            aria-pressed={searchOpen}
            className={SEARCH_PILL_CLASS}
          >
            <span className={SEARCH_PILL_ICON_CLASS}>
              <RdIcon name="search" size={18} />
            </span>
            <span className={SEARCH_PILL_TEXT_CLASS}>{searchLabel}</span>
          </button>
        </div>

        {showFailure && (
          <div className={FAILURE_PANEL_CLASS}>
            <span className={FAILURE_TITLE_CLASS}>{t("home.load_failed")}</span>
            <span className={FAILURE_BODY_CLASS}>
              {t("playlist.load_failed_desc")}
            </span>
            <RetryButton onClick={onRetry} />
          </div>
        )}

        {!showFailure && (
          <>
            <MyWaveHero />
            {/* every section rises in as it scrolls into view (Reveal), once */}
            <div className={SECTIONS_STACK_CLASS}>
              {mixesLoading ? (
                <MixesSectionSkeleton />
              ) : hasMixes ? (
                <Reveal>
                  <DailyMixesSection
                    mixes={dailyMixes}
                    number={nextNumber()}
                    first={takeFirst()}
                  />
                </Reveal>
              ) : null}

              {feedTracks.map((section) => (
                <Reveal key={section.kind}>
                  <TrackRowList
                    number={nextNumber()}
                    title={t(section.titleKey)}
                    tracks={section.tracks}
                    onPlayTrack={startRadio}
                    onPlayAll={playList}
                    first={takeFirst()}
                  />
                </Reveal>
              ))}

              {fallbackRepeats.length > 0 && (
                <Reveal>
                  <TrackRowList
                    number={nextNumber()}
                    title={t("home.whatEveryonesOn")}
                    tracks={fallbackRepeats}
                    onPlayTrack={startRadio}
                    onPlayAll={playList}
                    first={takeFirst()}
                  />
                </Reveal>
              )}

              {currentlyTrending.length > 0 && (
                <Reveal>
                  <TrendingCards
                    number={nextNumber()}
                    title={t("home.currentlyTrending")}
                    items={currentlyTrending}
                    limit={8}
                    first={takeFirst()}
                  />
                </Reveal>
              )}

              {recentlyPlayed && recentlyPlayed.length > 0 && (
                <Reveal>
                  <PopularTracksSection
                    number={nextNumber()}
                    title={t("home.jumpBackIn")}
                    items={recentlyPlayed}
                    limit={8}
                    first={takeFirst()}
                  />
                </Reveal>
              )}

              {popularAlbums.length > 0 && (
                <Reveal>
                  <PopularTracksSection
                    number={nextNumber()}
                    title={t("home.popularAlbums")}
                    items={popularAlbums}
                    limit={8}
                    first={takeFirst()}
                  />
                </Reveal>
              )}

              {mostSaved.length > 0 && (
                <Reveal>
                  <PopularTracksSection
                    number={nextNumber()}
                    title={t("home.mostSaved")}
                    items={mostSaved}
                    limit={8}
                    first={takeFirst()}
                  />
                </Reveal>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
