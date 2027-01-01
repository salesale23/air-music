import { useEffect, useMemo, useRef, useState } from "react";
import { Refresh2Line } from "@mingcute/react";
import { LuTrash2 } from "react-icons/lu";
import { useTranslation } from "@/languages";
import { usePageBackdrop } from "@/shared/lib";
import { useCachedCover } from "../../hooks/useLikesCover";
import {
  HERO_BUTTON_CLASS,
  HERO_GLASS_BUTTON_CLASS,
  PAGE_ROOT_CLASS,
} from "@/shared/ui";
import Button from "@/shared/ui/Button";
import {
  clearStorageCategories,
  formatStorageBytes,
} from "@/shared/utils/cacheManager";
import { HeroTrackSearch } from "../../ui/TrackSearch";
import TrackListEmptyState from "../../ui/TrackListEmptyState";
import { SongListBody } from "../../ui/SongListBody";
import TrackPageShell from "../../ui/TrackPageShell";
import { TrackSortMenu } from "../../ui/TrackSort";
import { SongCollectionHero } from "../../ui/SongCollectionHero";
import { useTrackListControls } from "../../ui/useTrackListControls";
import { useCachedTracksStore } from "../store/cachedTracksStore";
import CachedSongsCover from "./CachedSongsCover";
import CachedTrackList from "./CachedTrackList";

const PAGE_KEY = "cached";
const SANS_FONT = { fontFamily: "var(--font-inter)" };

export default function CachedTracksPage() {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const items = useCachedTracksStore((state) => state.items);
  const loaded = useCachedTracksStore((state) => state.loaded);
  const load = useCachedTracksStore((state) => state.load);
  const [clearing, setClearing] = useState(false);
  const cachedSongsCover = useCachedCover();
  usePageBackdrop(cachedSongsCover);

  useEffect(() => {
    void load();
  }, [load]);

  const tracks = useMemo(() => items.map((item) => item.track), [items]);
  const totalBytes = useMemo(
    () => items.reduce((sum, item) => sum + item.bytes, 0),
    [items],
  );

  const { sort, search, entries, playAll, shuffle, submitSearch } =
    useTrackListControls(
      tracks,
      PAGE_KEY,
      t("library.cached.title"),
      scrollRef,
    );
  const empty = tracks.length === 0;

  const clearAll = async () => {
    setClearing(true);
    try {
      await clearStorageCategories(["audio"]);
      await load();
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className={PAGE_ROOT_CLASS}>
      <TrackPageShell
        scrollRef={scrollRef}
        itemCount={tracks.length}
        hero={
          <SongCollectionHero
            cover={<CachedSongsCover className="absolute inset-0" />}
            title={t("library.cached.title")}
            subtitle={t("library.cached.subtitle")}
            songCount={tracks.length}
            extraMeta={!empty && formatStorageBytes(totalBytes)}
            empty={empty}
            onPlayAll={playAll}
            onShuffle={shuffle}
            search={
              <HeroTrackSearch
                search={search}
                totalCount={tracks.length}
                onSubmit={submitSearch}
              />
            }
            sort={<TrackSortMenu sort={sort} disabled={tracks.length < 2} />}
            trailing={
              !empty && (
                <Button
                  variant="secondary"
                  onClick={() => void clearAll()}
                  disabled={clearing}
                  className={`${HERO_BUTTON_CLASS} ${HERO_GLASS_BUTTON_CLASS} !w-[52px] !p-0 text-text-primary`}
                  title={t("library.cached.clear_all")}
                  aria-label={t("library.cached.clear_all")}
                >
                  <LuTrash2 size={17} />
                </Button>
              )
            }
          />
        }
      >
        <SongListBody
          isLoading={!loaded}
          isEmpty={empty}
          emptyState={
            <TrackListEmptyState
              style={SANS_FONT}
              icon={<Refresh2Line size={40} className="text-border-alpha-33" />}
              title={t("library.cached.empty_title")}
              subtitle={t("library.cached.empty_subtitle")}
            />
          }
          search={search}
        >
          <CachedTrackList
            entries={entries}
            queue={sort.sorted}
            highlight={search.activeQuery || undefined}
            scrollRef={scrollRef}
          />
        </SongListBody>
      </TrackPageShell>
    </div>
  );
}
