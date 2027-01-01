import { useTranslation } from "@/languages";
import { useTweenedNumber } from "@/shared/hooks";
import { SegmentBar } from "@/shared/ui";
import type { ImportJob } from "@/shared/contracts/imports";
import type { LibraryViewMode } from "../types";
import { useModalStore } from "../store/modalStore";
import { useImportStore } from "../store/importStore";
import { RdIcon } from "@/shared/ui/rd-icons/RdIcon";
import {
  LIB_CARD_CLASS,
  LIB_COVER_CLASS,
  LIB_FALLBACK_ICON_CLASS,
  LIB_ROW_CLASS,
  LIB_ROW_COVER_CLASS,
  LIB_ROW_MAIN_CLASS,
  LIB_SUBTITLE_MONO_CLASS,
  LIB_TEXT_STACK_CLASS,
  LIB_TITLE_CLASS,
} from "./libraryRdClasses";

type Translator =
  ReturnType<typeof useTranslation> extends { t: infer F } ? F : never;

interface ImportingPlaylistCardProps {
  job: ImportJob;
  viewMode?: LibraryViewMode;
}

interface ImportPhase {
  queued: boolean;
  running: boolean;
  awaiting: boolean;
  finalizing: boolean;
}

// Animated in-flight import (brand-new card in the rd look): accent pulse dot,
// accent spinner and an editorial mono status line.
const CARD_DOT_CLASS = "inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-rd-accent";
const ROW_SPINNER_CLASS =
  "h-5 w-5 animate-spin rounded-full border-2 border-rd-surface-highest border-t-rd-accent";
const TILE_SPINNER_CLASS =
  "h-7 w-7 animate-spin rounded-full border-2 border-rd-surface-highest border-t-rd-accent";
const ROW_ACTIVE_CLASS = "cursor-pointer hover:bg-rd-surface-high";
const ROW_IDLE_CLASS = "cursor-default";
const TILE_ACTIVE_CLASS = "cursor-pointer opacity-95 hover:opacity-100";
const TILE_IDLE_CLASS = "cursor-default opacity-70";
const LIST_ROW_BODY_CLASS = `${LIB_ROW_CLASS} select-none`;
const REVIEW_CHIP_CLASS =
  "shrink-0 rounded-full bg-rd-primary px-gutter-sm py-gutter-xs font-rd-mono text-rd-mono-sm uppercase tracking-wider text-rd-on-primary";
const TILE_BADGE_CLASS =
  "absolute right-gutter-sm top-gutter-sm max-w-[calc(100%-16px)] truncate rounded-full bg-rd-secondary-container px-gutter-sm py-gutter-xs font-rd-mono text-[10px] uppercase tracking-wider text-rd-on-secondary-container";
const PROGRESS_BOX =
  "absolute inset-x-gutter-sm bottom-gutter-sm flex flex-col gap-gutter-sm";
const PROGRESS_VALUE =
  "font-rd-display text-[28px] font-semibold leading-none tabular-nums text-rd-on-surface";
const PROGRESS_TOTAL =
  "font-rd-mono text-rd-mono-sm tabular-nums text-rd-on-surface-variant";

function phaseOf(job: ImportJob): ImportPhase {
  return {
    queued: job.status === "queued",
    running: job.status === "running",
    awaiting: job.status === "awaiting_decision",
    finalizing: job.status === "finalizing",
  };
}

function subtitleFor(
  phase: ImportPhase,
  counts: { total: number; processed: number },
  t: Translator,
): string {
  const { queued, running, awaiting, finalizing } = phase;
  const { total, processed } = counts;
  if (queued) return t("import.status_queued");
  if (running) {
    return total
      ? t("import.status_running_progress", { count: processed, total })
      : t("import.status_searching_sub");
  }
  if (awaiting) return t("import.status_awaiting_decision");
  if (finalizing) return t("import.status_finalizing_sub");
  return t("import.status_searching");
}

function StatusDot({ pulsing }: { pulsing: boolean }) {
  return (
    <span className={`${CARD_DOT_CLASS} ${pulsing ? "animate-pulse" : ""}`} />
  );
}

function ImportShareBar({
  imported,
  skipped,
  total,
}: {
  imported: number;
  skipped: number;
  total: number;
}) {
  return (
    <SegmentBar
      className="h-1.5"
      segments={[
        { key: "imported", value: imported, swatch: "bg-rd-accent" },
        {
          key: "skipped",
          value: skipped,
          swatch: "bg-rd-on-surface-variant",
        },
        {
          key: "left",
          value: Math.max(0, total - imported - skipped),
          swatch: "bg-rd-surface-highest",
        },
      ]}
    />
  );
}

function openReviewFor(jobId: string) {
  const { reviewItems, approvedTracks } = useImportStore.getState();
  useModalStore
    .getState()
    .openImportReview(
      jobId,
      reviewItems ?? undefined,
      approvedTracks ?? undefined,
    );
}

function ImportListTile({
  title,
  subtitle,
  awaiting,
}: {
  title: string;
  subtitle: string;
  awaiting: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className={LIB_ROW_MAIN_CLASS}>
        <div className={LIB_ROW_COVER_CLASS}>
          {awaiting ? (
            <RdIcon
              name="playlist_play"
              size={22}
              className={LIB_FALLBACK_ICON_CLASS}
            />
          ) : (
            <div className={ROW_SPINNER_CLASS} />
          )}
        </div>

        <div className={`${LIB_TEXT_STACK_CLASS} flex-1`}>
          <h3 className={LIB_TITLE_CLASS} title={title}>
            {title}
          </h3>
          <p className={LIB_SUBTITLE_MONO_CLASS}>
            <StatusDot pulsing={!awaiting} />
            <span className="truncate">{subtitle}</span>
          </p>
        </div>
      </div>

      {awaiting && (
        <span className={REVIEW_CHIP_CLASS}>{t("import.review_action")}</span>
      )}
    </>
  );
}

function ImportGridTile({
  title,
  subtitle,
  processed,
  total,
  imported,
  skipped,
  awaiting,
  showProgress,
}: {
  title: string;
  subtitle: string;
  processed: number;
  total: number;
  imported: number;
  skipped: number;
  awaiting: boolean;
  showProgress: boolean;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className={`${LIB_COVER_CLASS} flex flex-col items-center justify-center`}>
        {awaiting ? (
          <RdIcon
            name="playlist_play"
            size={44}
            className={LIB_FALLBACK_ICON_CLASS}
          />
        ) : showProgress ? null : (
          <div className={TILE_SPINNER_CLASS} />
        )}

        {showProgress ? (
          // the storage overview in miniature: count, total and a share bar
          <div className={PROGRESS_BOX}>
            <div className="flex items-baseline gap-gutter-xs">
              <span className={PROGRESS_VALUE}>{processed}</span>
              <span className={PROGRESS_TOTAL}>/ {total}</span>
            </div>
            <ImportShareBar
              imported={imported}
              skipped={skipped}
              total={total}
            />
          </div>
        ) : null}

        {awaiting && (
          <span className={TILE_BADGE_CLASS}>
            {t("import.status_awaiting_decision")}
          </span>
        )}
      </div>

      <div className={LIB_TEXT_STACK_CLASS}>
        <span className={LIB_TITLE_CLASS} title={title}>
          {title}
        </span>
        <span className={LIB_SUBTITLE_MONO_CLASS}>
          <StatusDot pulsing={!awaiting} />
          <span className="truncate">{subtitle}</span>
        </span>
      </div>
    </>
  );
}

export default function ImportingPlaylistCard({
  job,
  viewMode = "grid",
}: ImportingPlaylistCardProps) {
  const { t } = useTranslation();
  const phase = phaseOf(job);
  const { awaiting, running } = phase;

  const displayTitle = job.title || t("import.active_import");
  const total = job.result?.total ?? 0;
  const imported = job.result?.imported ?? 0;
  const skipped = job.result?.skipped ?? 0;
  const processed = Math.round(useTweenedNumber(imported + skipped));
  const showProgress = running && total > 0;
  const displaySubtitle = subtitleFor(phase, { total, processed }, t);

  function handleClick() {
    if (awaiting) openReviewFor(job.id);
  }

  if (viewMode === "list") {
    return (
      <div
        onClick={handleClick}
        className={`${LIST_ROW_BODY_CLASS} ${
          awaiting ? ROW_ACTIVE_CLASS : ROW_IDLE_CLASS
        }`}
      >
        <ImportListTile
          title={displayTitle}
          subtitle={displaySubtitle}
          awaiting={awaiting}
        />
      </div>
    );
  }

  return (
    <div
      onClick={handleClick}
      className={`${LIB_CARD_CLASS} select-none ${
        awaiting ? TILE_ACTIVE_CLASS : TILE_IDLE_CLASS
      }`}
      draggable={false}
    >
      <ImportGridTile
        title={displayTitle}
        subtitle={displaySubtitle}
        processed={processed}
        total={total}
        imported={imported}
        skipped={skipped}
        awaiting={awaiting}
        showProgress={showProgress}
      />
    </div>
  );
}
