import { useRef, useState } from "react";
import { HeroTrackSearch } from "../../ui/TrackSearch";
import { TrackSortMenu } from "../../ui/TrackSort";
import { useTrackListControls } from "../../ui/useTrackListControls";
import { useTranslation } from "@/languages";
import { PAGE_ROOT_CLASS } from "@/shared/ui";
import { SongListBody } from "../../ui/SongListBody";
import TrackPageShell from "../../ui/TrackPageShell";
import { useLocalImport } from "../hooks/useLocalImport";
import { useLocalTracks } from "../hooks/useLocalTracks";
import LocalTrackList from "./LocalTrackList";
import LocalTracksEmpty from "./LocalTracksEmpty";
import LocalTracksHero from "./LocalTracksHero";
import RemoveAllLocalDialog from "./RemoveAllLocalDialog";

const PAGE_KEY = "local";

export default function LocalTracksPage() {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const { tracks, isLoading } = useLocalTracks();
  const { chooseFiles, importing } = useLocalImport();
  const [removeAllOpen, setRemoveAllOpen] = useState(false);

  const { sort, search, entries, playAll, shuffle, submitSearch } =
    useTrackListControls(
      tracks,
      PAGE_KEY,
      t("library.local.title"),
      scrollRef,
    );

  return (
    <div className={PAGE_ROOT_CLASS}>
      <TrackPageShell
        scrollRef={scrollRef}
        itemCount={tracks.length}
        hero={
          <LocalTracksHero
            tracks={tracks}
            importing={importing}
            onPlayAll={playAll}
            onShuffle={shuffle}
            onAddFiles={() => void chooseFiles()}
            onRemoveAll={() => setRemoveAllOpen(true)}
            search={
              <HeroTrackSearch
                search={search}
                totalCount={tracks.length}
                onSubmit={submitSearch}
              />
            }
            sort={<TrackSortMenu sort={sort} disabled={tracks.length < 2} />}
          />
        }
      >
        <SongListBody
          isLoading={isLoading}
          isEmpty={tracks.length === 0}
          emptyState={
            <LocalTracksEmpty
              importing={importing}
              onAddFiles={() => void chooseFiles()}
            />
          }
          search={search}
        >
          <LocalTrackList
            entries={entries}
            queue={sort.sorted}
            highlight={search.activeQuery || undefined}
            scrollRef={scrollRef}
          />
        </SongListBody>
      </TrackPageShell>
      <RemoveAllLocalDialog
        open={removeAllOpen}
        onClose={() => setRemoveAllOpen(false)}
      />
    </div>
  );
}
