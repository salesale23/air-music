import { useEffect as useEff, useRef as useBox, useState as useS } from "react";
import { formatArtists as joinArtists } from "@/shared/api/track";
import { useVirtualizer as useStackVirtualizer } from "@tanstack/react-virtual";
import {
  CheckLine as OkIcon,
  CloseLine as XIcon,
  InformationLine as InfoIcon,
  PauseFill as PauseGlyph,
  PlayFill as PlayGlyph,
  PlaylistFill as ListGlyph,
  TimeLine as ClockIcon,
} from "@mingcute/react";
import Sheet from "@/shared/ui/Dialog";
import CoverImg from "@/features/covers/ui/CoverImage";
import { useTranslation as useTr } from "@/languages";
import { useModalStore as useModals } from "../../store/modalStore";
import { useImportStore as useImporter } from "../../store/importStore";
import { LIBRARY_DIALOG_ROW_TITLE_CLASS as ROW_TITLE } from "../libraryRowClasses";
import {
  api as backend,
  mediaUrl as toMediaUrl,
  toClientTrack as asClientTrack,
  resolveApiErrorMessage as apiErrorText,
  type ImportReview as PendingReview,
  type ImportReviewDecision as ReviewVerdict,
} from "@/shared/api";
import {
  playerEngine as engine,
  usePlayerState as usePlaybackState,
} from "@/features/player";
import {
  useToast as useNotifier,
  DIALOG_BODY_16_CLASS as BODY_PAD,
  DialogActions as Actions,
  DialogButton as ActionBtn,
  INTERACTIVE_TEXT_CLASS as INLINE_TEXT,
  QUIET_INTERACTIVE_TEXT_CLASS as QUIET_TEXT,
  SlidingPill as Pill,
  UsageOverview as UsageMeter,
} from "@/shared/ui";
import { useTweenedNumber as useSmoothNumber } from "@/shared/hooks";
import { cn as cx } from "@/shared/lib";
import { notifyLibraryChanged as broadcastLibrary } from "../../hooks/usePlaylists";

type TrFn = ReturnType<typeof useTr> extends { t: infer F } ? F : never;
type Verdict = "approve" | "deny";
type Candidate = PendingReview extends { proposedTrack?: infer T }
  ? NonNullable<T>
  : never;

const MAX_LOAD_TRIES = 6;
const RETRY_GAP_MS = 400;
const PLACEHOLDER_ROWS = 3;
const ROW_HEIGHT_GUESS = 124;
const LIST_GAP = 10;
const LIST_OVERSCAN = 5;
const SCORE_CAP = 100;
const GOOD_SCORE = 80;
const GAP_CHAR = " ";

const VERDICT_CHOICES: readonly { value: Verdict; labelKey: string }[] = [
  { value: "approve", labelKey: "import.approve" },
  { value: "deny", labelKey: "import.deny" },
];

const TEXT_ACTION = `text-caption font-[500] ${INLINE_TEXT} px-[8px] py-[4px] rounded-control bg-transparent hover:bg-fill transition-colors cursor-pointer border-0`;

const LIST_BOX =
  "flex-1 min-h-[140px] max-h-[460px] overflow-y-auto overscroll-contain -mx-[8px] px-[8px]";
const ROW_CARD =
  "flex flex-col gap-[10px] p-[12px] rounded-item bg-fill transition-opacity duration-300";
const MATCH_ROW =
  "flex items-center justify-between gap-[12px] p-[8px] rounded-control bg-fill-subtle";
const MISS_ROW =
  "flex items-center justify-between gap-[12px] p-[8px] rounded-control bg-fill-subtle text-text-tertiary text-caption";

const PH_CARD = "flex flex-col gap-[10px] p-[12px] rounded-item bg-fill";
const PH_TOP = "flex items-center justify-between";
const PH_BAR_TITLE =
  "h-[13px] w-[58%] animate-pulse rounded-full bg-fill-hover";
const PH_PILL = "h-[19px] w-[68px] animate-pulse rounded-full bg-fill";
const PH_ROW =
  "flex items-center gap-[10px] p-[8px] rounded-control bg-fill-subtle";
const PH_ART =
  "h-[38px] w-[38px] shrink-0 animate-pulse rounded-control bg-fill";
const PH_LINES = "flex flex-col gap-[6px] flex-1 min-w-0";
const PH_BAR_SUB = "h-[12px] w-[46%] animate-pulse rounded-full bg-fill-hover";
const PH_BAR_TINY = "h-[10px] w-[28%] animate-pulse rounded-full bg-fill";
const PH_BUTTON =
  "h-[30px] w-[132px] shrink-0 animate-pulse rounded-item bg-fill";

const HEAD_ROW = "flex items-start justify-between gap-[12px]";
const HEAD_TEXT = "flex flex-col gap-[4px] min-w-0 flex-1";
const HEAD_TITLE =
  "m-0 text-heading font-[500] text-text-primary flex items-center gap-[8px]";
const COUNT_BADGE =
  "text-caption px-[8px] py-[2px] rounded-full bg-fill text-text-secondary font-normal tabular-nums";
const HEAD_DESC = "m-0 text-body text-text-tertiary";
const SELECT_ROW = "flex items-center gap-[6px] shrink-0 pt-[2px]";
const DOT_CLASS = "text-text-tertiary text-[11px]";
const OVERVIEW_META = "text-body tabular-nums text-text-tertiary";

const TOGGLE_BOX =
  "inline-flex h-[30px] shrink-0 items-center rounded-item bg-fill p-[3px]";
const TOGGLE_PILL = "rounded-control bg-fill-hover";
const TOGGLE_LABEL = "relative flex items-center gap-[4px]";

const CAND_MAIN = "flex items-center gap-[10px] min-w-0 flex-1";
const ART_WRAP =
  "relative h-[38px] w-[38px] rounded-control bg-fill overflow-hidden shrink-0 flex items-center justify-center group/cover cursor-pointer select-none";
const ART_IMG = "object-cover";
const ART_ICON = "text-text-tertiary";
const PAUSE_ICON = "text-white";
const PLAY_ICON = "text-white ml-[2px]";
const CAND_TEXT = "flex flex-col min-w-0 flex-1";
const CAND_TITLE = "text-body font-[500] truncate text-text-primary";
const CAND_META =
  "flex items-center gap-[6px] text-[11px] text-text-tertiary truncate";
const CLIP = "truncate";
const DURATION_BOX = "shrink-0 flex items-center gap-[2px]";

const ENTRY_TOP = "flex items-start justify-between gap-[10px]";
const SOURCE_ARTIST = "text-caption text-text-tertiary truncate";
const NO_SHRINK = "shrink-0";
const BADGE_BASE =
  "inline-flex items-center gap-[4px] text-[11px] px-[8px] py-[3px] rounded-full font-[500]";
const SKIP_BADGE =
  "text-[11px] px-[8px] py-[3px] rounded-full bg-fill text-text-tertiary font-[500]";

const VIRTUAL_BOX = "relative w-full";
const EMPTY_BOX =
  "flex flex-col items-center justify-center py-[48px] gap-[10px] text-text-tertiary";
const EMPTY_ICON = "opacity-70";
const EMPTY_TEXT = "text-body";
const LIST_STACK = "flex flex-col gap-[10px]";
const FOOTER_GAP = "mt-[4px]";

function clockText(ms?: number): string {
  if (!ms || ms <= 0) return "";
  const totalSecs = Math.round(ms / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

function identityOf(item: PendingReview): string {
  const trackKey = item.sourceTrack?.sourceId
    ? `${item.sourceTrack.sourceId}:${item.position}`
    : `${item.sourceTrack?.title ?? ""}:${joinArtists(item.sourceTrack?.artists)}:${item.position}`;
  return item.id ? `${item.id}` : trackKey;
}

function uniqueReviews(reviewItems: PendingReview[]): PendingReview[] {
  const seen = new Set<string>();
  const unique: PendingReview[] = [];
  for (const item of reviewItems) {
    const key = identityOf(item);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

function defaultVerdicts(
  reviewItems: PendingReview[],
): Record<string, Verdict> {
  const initialVerdicts: Record<string, Verdict> = {};
  for (const item of reviewItems) {
    initialVerdicts[item.id] = item.proposedTrack ? "approve" : "deny";
  }
  return initialVerdicts;
}

/** tracks auto-matched for this job, taken from the modal or the import store */
function preApprovedFor(jobId: string) {
  const importState = useImporter.getState();
  const fromModal = useModals.getState().importReviewApprovedTracks;
  if (fromModal) return fromModal;
  const fromStore =
    importState.job?.id === jobId ? importState.approvedTracks : null;
  return fromStore || [];
}

/** reread the job once a decision lands and wipe the review state */
async function reloadAfterReview(jobId: string) {
  const finalJob = await backend.getPlaylistImport(jobId).catch(() => null);
  useImporter.setState({
    job: finalJob ?? null,
    isPolling: false,
    reviewItems: null,
    approvedTracks: null,
  });
}

async function closeOutReview(
  jobId: string,
  finalized: boolean | undefined,
  close: () => void,
) {
  await reloadAfterReview(jobId);
  if (finalized) broadcastLibrary();
  close();
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchReviewItems(
  jobId: string,
  isActive: () => boolean,
): Promise<PendingReview[] | null> {
  for (let attempt = 0; attempt < MAX_LOAD_TRIES; attempt++) {
    if (!isActive()) return null;
    try {
      const res = await backend.getPlaylistImportReview(jobId);
      if (!isActive()) return null;
      const allItems = uniqueReviews(res.items || []);
      if (allItems.length > 0) return allItems;
    } catch {
      // still cooking; another attempt may return the list
    }
    if (attempt + 1 < MAX_LOAD_TRIES) {
      await wait(RETRY_GAP_MS);
    }
  }
  return null;
}

function PlaceholderCard() {
  return (
    <div className={PH_CARD}>
      <div className={PH_TOP}>
        <div className={PH_BAR_TITLE} />
        <div className={PH_PILL} />
      </div>
      <div className={PH_ROW}>
        <div className={PH_ART} />
        <div className={PH_LINES}>
          <div className={PH_BAR_SUB} />
          <div className={PH_BAR_TINY} />
        </div>
        <div className={PH_BUTTON} />
      </div>
    </div>
  );
}

function PlaceholderList() {
  const slots = Array.from({ length: PLACEHOLDER_ROWS }, (_, index) => index);
  return (
    <>
      {slots.map((index) => (
        <PlaceholderCard key={index} />
      ))}
    </>
  );
}

function HeaderBlock({
  count,
  loading,
  onSelectAll: selectAll,
  onDeselectAll: clearAll,
  t: tr,
}: {
  count: number;
  loading: boolean;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  t: TrFn;
}) {
  return (
    <div className={HEAD_ROW}>
      <div className={HEAD_TEXT}>
        <h2 className={HEAD_TITLE}>
          {tr("import.review_title")}
          {count > 0 && <span className={COUNT_BADGE}>{count}</span>}
        </h2>
        <p className={HEAD_DESC}>{tr("import.review_description")}</p>
      </div>

      {count > 0 && !loading && (
        <div className={SELECT_ROW}>
          <button type="button" onClick={selectAll} className={TEXT_ACTION}>
            {tr("import.select_all")}
          </button>
          <span className={DOT_CLASS}>•</span>
          <button type="button" onClick={clearAll} className={TEXT_ACTION}>
            {tr("import.deselect_all")}
          </button>
        </div>
      )}
    </div>
  );
}

function SummaryBlock({
  addCount: added,
  itemCount: total,
  matchedCount: matched,
  approvedCount: approved,
  skippedCount: skipped,
  t: tr,
}: {
  addCount: number;
  itemCount: number;
  matchedCount: number;
  approvedCount: number;
  skippedCount: number;
  t: TrFn;
}) {
  return (
    <UsageMeter
      value={String(added)}
      unit={tr("import.overview_unit", { count: added })}
      meta={
        <span className={OVERVIEW_META}>
          {tr("import.overview_review", { count: total })}
        </span>
      }
      segments={[
        {
          key: "matched",
          value: matched,
          swatch: "bg-text-primary",
          label: tr("import.overview_matched", { count: matched }),
        },
        {
          key: "added",
          value: approved,
          swatch: "bg-text-secondary",
          label: tr("import.overview_added", { count: approved }),
        },
        {
          key: "skipped",
          value: skipped,
          swatch: "bg-text-tertiary/40",
          label: tr("import.overview_skipped", { count: skipped }),
        },
      ]}
    />
  );
}

function VerdictToggle({
  reviewId: rowId,
  decision: verdict,
  onDecision: choose,
  t: tr,
}: {
  reviewId: string;
  decision: Verdict;
  onDecision: (reviewId: string, next: Verdict) => void;
  t: TrFn;
}) {
  return (
    <div className={TOGGLE_BOX}>
      {VERDICT_CHOICES.map((option) => {
        const active = verdict === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => choose(rowId, option.value)}
            className={cx(
              "relative inline-flex h-full cursor-pointer items-center gap-[4px] rounded-control border-0 bg-transparent px-[10px] text-caption font-[500] transition-colors",
              active ? "text-text-primary" : QUIET_TEXT,
            )}
          >
            {active ? (
              <Pill
                layoutId={`import-decision-${rowId}`}
                className={TOGGLE_PILL}
              />
            ) : null}
            <span className={TOGGLE_LABEL}>
              {option.value === "approve" ? (
                <OkIcon size={14} />
              ) : (
                <XIcon size={14} />
              )}
              {tr(option.labelKey)}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function MatchScore({ score }: { score: number }) {
  return (
    <span
      className={`shrink-0 font-medium ${
        score >= GOOD_SCORE ? "text-text-primary" : "text-text-secondary"
      }`}
    >
      {score}%
    </span>
  );
}

function MatchRow({
  proposed: candidate,
  current: isCurrent,
  playing,
  score,
  reviewId: rowId,
  decision: verdict,
  onTogglePlay: togglePlay,
  onDecision: choose,
  t: tr,
}: {
  proposed: Candidate;
  current: boolean;
  playing: boolean;
  score: number | undefined;
  reviewId: string;
  decision: Verdict;
  onTogglePlay: (track: any) => void;
  onDecision: (reviewId: string, next: Verdict) => void;
  t: TrFn;
}) {
  const overlayClass = `absolute inset-0 flex items-center justify-center bg-black/45 text-white transition-opacity duration-150 ${
    isCurrent
      ? "opacity-100"
      : "opacity-0 group-hover/cover:opacity-100 hover:bg-black/55"
  }`;
  return (
    <div className={MATCH_ROW}>
      <div className={CAND_MAIN}>
        <div
          className={ART_WRAP}
          onClick={() => togglePlay(candidate)}
          title={playing ? tr("player.pause") : tr("player.play")}
        >
          {candidate.cover ? (
            <CoverImg
              src={toMediaUrl(candidate.cover.url)}
              alt={candidate.title}
              fill
              sizes="38px"
              className={ART_IMG}
            />
          ) : (
            <ListGlyph size={18} className={ART_ICON} />
          )}

          {/* hover layer with a quick play or pause control */}
          <div className={overlayClass}>
            {playing ? (
              <PauseGlyph size={18} className={PAUSE_ICON} />
            ) : (
              <PlayGlyph size={18} className={PLAY_ICON} />
            )}
          </div>
        </div>

        <div className={CAND_TEXT}>
          <span className={CAND_TITLE}>{candidate.title}</span>
          <div className={CAND_META}>
            <span className={CLIP}>{joinArtists(candidate.artists)}</span>
            {candidate.durationMs ? (
              <span className={DURATION_BOX}>
                <ClockIcon size={10} />
                {clockText(candidate.durationMs)}
              </span>
            ) : null}
            {score !== undefined ? <MatchScore score={score} /> : null}
          </div>
        </div>
      </div>

      {/* same segmented control as the settings switch */}
      <VerdictToggle
        reviewId={rowId}
        decision={verdict}
        onDecision={choose}
        t={tr}
      />
    </div>
  );
}

function ReviewEntry({
  item: entry,
  decision: verdict,
  currentTrackId: nowPlayingId,
  isPlaying,
  onDecision: choose,
  onTogglePlay: togglePlay,
  t: tr,
}: {
  item: PendingReview;
  decision: Verdict;
  currentTrackId: string | undefined;
  isPlaying: boolean;
  onDecision: (reviewId: string, next: Verdict) => void;
  onTogglePlay: (track: any) => void;
  t: TrFn;
}) {
  const candidate = entry.proposedTrack;
  const autoMatched = entry.reason === "auto_matched";
  const score =
    entry.score !== undefined
      ? Math.max(0, Math.min(SCORE_CAP, Math.round(entry.score)))
      : undefined;
  const candidateIsCurrent = Boolean(
    candidate && nowPlayingId === candidate.id,
  );

  return (
    <>
      {/* what the import file listed */}
      <div className={ENTRY_TOP}>
        <div className={CAND_TEXT}>
          <span className={ROW_TITLE}>{entry.sourceTrack.title}</span>
          <span className={SOURCE_ARTIST}>
            {joinArtists(entry.sourceTrack.artists)}
            {entry.sourceTrack.durationMs ? (
              <>
                {GAP_CHAR}• {clockText(entry.sourceTrack.durationMs)}
              </>
            ) : null}
          </span>
        </div>

        {/* how the row was matched */}
        <div className={NO_SHRINK}>
          <span
            className={cx(
              BADGE_BASE,
              autoMatched
                ? "bg-fill-hover text-text-primary"
                : "bg-fill text-text-secondary",
            )}
          >
            {autoMatched ? <OkIcon size={12} /> : <InfoIcon size={12} />}
            {tr(`import.reason_${entry.reason}`) ||
              (autoMatched ? "Matched" : entry.reason)}
          </span>
        </div>
      </div>

      {/* the track we would add instead */}
      {candidate ? (
        <MatchRow
          proposed={candidate}
          current={candidateIsCurrent}
          playing={candidateIsCurrent && isPlaying}
          score={score}
          reviewId={entry.id}
          decision={verdict}
          onTogglePlay={togglePlay}
          onDecision={choose}
          t={tr}
        />
      ) : (
        <div className={MISS_ROW}>
          <span>{tr("import.no_candidate_found")}</span>
          <span className={SKIP_BADGE}>{tr("import.skipped")}</span>
        </div>
      )}
    </>
  );
}

export default function ImportReviewDialog() {
  const { t: tr } = useTr();
  const { toast: notify } = useNotifier();

  const isOpen = useModals((s) => s.importReviewOpen);
  const jobId = useModals((s) => s.importReviewJobId);
  const closeDialog = useModals((s) => s.closeImportReview);

  const { currentTrack, status: playerStatus } = usePlaybackState();
  const isPlaying = playerStatus === "playing";

  const [fetching, setFetching] = useS(false);
  const [saving, setSaving] = useS(false);
  const [entries, setEntries] = useS<PendingReview[]>([]);
  const [verdicts, setVerdicts] = useS<Record<string, Verdict>>({});

  const scrollerRef = useBox<HTMLDivElement>(null);

  // the 10px gap estimate lines up with the card height plus spacing
  const virtualizer = useStackVirtualizer({
    count: entries.length,
    getScrollElement: () => scrollerRef.current,
    estimateSize: () => ROW_HEIGHT_GUESS,
    getItemKey: (index) => entries[index]?.id || index,
    gap: LIST_GAP,
    overscan: LIST_OVERSCAN,
  });

  function previewToggle(proposedTrack: any) {
    const isThisCurrent = currentTrack?.id === proposedTrack.id;
    if (isThisCurrent) {
      engine.togglePlayPause();
      return;
    }
    engine.primeUserGesture();
    const clientTrack = asClientTrack(proposedTrack);
    void engine.playTrack(
      clientTrack,
      [clientTrack],
      tr("import.review_title"),
      clientTrack.coverUrl,
    );
  }

  useEff(() => {
    if (!isOpen || !jobId) {
      setEntries([]);
      setVerdicts({});
      return;
    }

    const modalSnap = useModals.getState();
    const importSnap = useImporter.getState();
    const cached =
      modalSnap.importReviewPrefetched ||
      (importSnap.job?.id === jobId ? importSnap.reviewItems : null);

    const adopt = (unique: PendingReview[]) => {
      setEntries(unique);
      setVerdicts(defaultVerdicts(unique));
      setFetching(false);
    };

    if (cached && cached.length > 0) {
      adopt(uniqueReviews(cached));
      return;
    }

    let alive = true;
    setFetching(true);

    const closeEmpty = async () => {
      setFetching(false);
      const autoTracks = preApprovedFor(jobId);
      const jobSnapshot = useImporter.getState().job;
      if (
        autoTracks.length === 0 ||
        jobSnapshot?.status !== "awaiting_decision"
      ) {
        return;
      }
      const reply = await backend
        .skipPlaylistImportReview(
          jobId,
          autoTracks,
          jobSnapshot?.title,
          jobSnapshot?.description,
          jobSnapshot?.coverUrl,
        )
        .catch(() => null);
      if (!alive) return;
      if (reply?.finalized) {
        await reloadAfterReview(jobId);
        broadcastLibrary();
        closeDialog();
      }
    };

    void fetchReviewItems(jobId, () => alive).then(async (unique) => {
      if (!alive) return;
      if (unique !== null) {
        adopt(unique);
        return;
      }
      await closeEmpty();
    });

    return () => {
      alive = false;
    };
  }, [isOpen, jobId, closeDialog, tr, notify]);

  function setVerdict(reviewId: string, decision: Verdict) {
    setVerdicts((prev) => ({ ...prev, [reviewId]: decision }));
  }

  async function applyAll() {
    if (!jobId || saving) return;
    setSaving(true);

    try {
      const decisionList: ReviewVerdict[] = entries.map((item) => ({
        reviewId: item.id,
        decision: verdicts[item.id] || "deny",
      }));

      const userApprovedTracks = entries
        .filter(
          (item) =>
            (verdicts[item.id] || "deny") === "approve" &&
            Boolean(item.proposedTrack),
        )
        .map((item) => item.proposedTrack!);

      const jobSnapshot = useImporter.getState().job;
      const res = await backend.decidePlaylistImportReview(
        jobId,
        decisionList,
        [...preApprovedFor(jobId), ...userApprovedTracks],
        jobSnapshot?.title,
        jobSnapshot?.description,
        jobSnapshot?.coverUrl,
      );

      await closeOutReview(jobId, res.finalized, closeDialog);
    } catch (err) {
      notify(apiErrorText(err, tr, "import.status_failed"), "error");
    } finally {
      setSaving(false);
    }
  }

  async function skipAll() {
    if (!jobId || saving) return;
    setSaving(true);

    try {
      const jobSnapshot = useImporter.getState().job;
      const res = await backend.skipPlaylistImportReview(
        jobId,
        preApprovedFor(jobId),
        jobSnapshot?.title,
        jobSnapshot?.description,
        jobSnapshot?.coverUrl,
      );

      await closeOutReview(jobId, res.finalized, closeDialog);
    } catch (err) {
      notify(apiErrorText(err, tr, "import.status_failed"), "error");
    } finally {
      setSaving(false);
    }
  }

  function selectAll() {
    setVerdicts(defaultVerdicts(entries));
  }

  function clearAll() {
    const next: Record<string, Verdict> = {};
    for (const item of entries) next[item.id] = "deny";
    setVerdicts(next);
  }

  const approvedN = Object.values(verdicts).filter(
    (value) => value === "approve",
  ).length;
  const modalMatched = useModals(
    (s) => s.importReviewApprovedTracks?.length ?? null,
  );
  const storeMatched = useImporter((s) =>
    s.job?.id === jobId ? (s.approvedTracks?.length ?? 0) : 0,
  );
  const matchedN = modalMatched ?? storeMatched;
  const skippedN = entries.length - approvedN;
  const addN = Math.round(useSmoothNumber(matchedN + approvedN));

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(next) => (!next ? closeDialog() : undefined)}
      maxWidth={540}
    >
      <div className={`${BODY_PAD} min-h-0`}>
        {/* title and bulk selection */}
        <HeaderBlock
          count={entries.length}
          loading={fetching}
          onSelectAll={selectAll}
          onDeselectAll={clearAll}
          t={tr}
        />

        {!fetching && entries.length > 0 && (
          <SummaryBlock
            addCount={addN}
            itemCount={entries.length}
            matchedCount={matchedN}
            approvedCount={approvedN}
            skippedCount={skippedN}
            t={tr}
          />
        )}

        {/* scrolling review list */}
        <div ref={scrollerRef} className={LIST_BOX}>
          {!fetching && entries.length === 0 ? (
            <div className={EMPTY_BOX}>
              <ListGlyph size={28} className={EMPTY_ICON} />
              <span className={EMPTY_TEXT}>{tr("common.no_results")}</span>
            </div>
          ) : fetching ? (
            <div className={LIST_STACK}>
              <PlaceholderList />
            </div>
          ) : (
            <div
              className={VIRTUAL_BOX}
              style={{
                height: `${virtualizer.getTotalSize()}px`,
              }}
            >
              {virtualizer.getVirtualItems().map((virtualRow) => {
                const item = entries[virtualRow.index];
                if (!item) return null;
                const decision = verdicts[item.id] || "deny";

                return (
                  <div
                    key={virtualRow.key}
                    ref={virtualizer.measureElement}
                    data-index={virtualRow.index}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${virtualRow.start}px)`,
                    }}
                    className={cx(
                      ROW_CARD,
                      decision !== "approve" && "opacity-60 hover:opacity-100",
                    )}
                  >
                    <ReviewEntry
                      item={item}
                      decision={decision}
                      currentTrackId={currentTrack?.id}
                      isPlaying={isPlaying}
                      onDecision={setVerdict}
                      onTogglePlay={previewToggle}
                      t={tr}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* confirm or dismiss the whole review */}
        <Actions className={FOOTER_GAP}>
          <ActionBtn type="button" onClick={closeDialog} disabled={saving}>
            {tr("common.close")}
          </ActionBtn>
          <ActionBtn
            type="button"
            onClick={() => void skipAll()}
            disabled={saving || fetching || entries.length === 0}
          >
            {tr("import.skip_all")}
          </ActionBtn>
          <ActionBtn
            type="button"
            variant="primary"
            onClick={() => void applyAll()}
            disabled={fetching || entries.length === 0}
            loading={saving}
          >
            {saving
              ? tr("import.applying")
              : `${tr("import.apply_decisions")} (${approvedN})`}
          </ActionBtn>
        </Actions>
      </div>
    </Sheet>
  );
}
