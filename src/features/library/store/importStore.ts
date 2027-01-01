import { create } from "zustand";
import type { ImportJob, ImportReview } from "@/shared/api";
import type { ImportSource, Track } from "@/shared/contracts";
import { notifyLibraryChanged } from "../hooks/usePlaylists";
import { detectImportSource } from "../services/import";
import {
  runClientImport,
  type ClientImportOutcome,
  type ImportProgress,
} from "../services/import/manager/clientImportManager";
import {
  createLocalImportJob,
  failImportWithNoMatches,
  finalizeLocalImport,
  onLocalImportJobChange,
  updateLocalImportJob,
} from "../services/import/manager/localImportJobs";
import { useModalStore, type TrackDetail } from "./modalStore";
import { createTranslatorSync, getStoredLocale } from "@/languages";
import { watchPendingTrackAfterImport } from "./importPendingTrack";

export interface ActiveImportState {
  job: ImportJob | null;
  isPolling: boolean;
  error: string | null;
  pendingTrack: TrackDetail | null;
  reviewItems: ImportReview[] | null;
  approvedTracks: Track[] | null;
  startImport: (
    url: string,
    pendingTrack?: TrackDetail | null,
  ) => Promise<ImportJob>;
  cancelPolling: () => void;
  reset: () => void;
}

let activeAbortController: AbortController | null = null;

function cleanupActiveImport() {
  activeAbortController?.abort();
  activeAbortController = null;
}

const blankImportState = () =>
  ({
    job: null,
    isPolling: false,
    error: null,
    pendingTrack: null,
    reviewItems: null,
    approvedTracks: null,
  }) satisfies Partial<ActiveImportState>;

function progressPatch(progress: ImportProgress): Partial<ImportJob> {
  const { title, description, coverUrl } = progress;
  return {
    status: "running",
    result: progress.result,
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(coverUrl ? { coverUrl } : {}),
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return createTranslatorSync(getStoredLocale())("import.error_failed");
}

const hasImportCandidates = (outcome: ClientImportOutcome) =>
  outcome.approvedTracks.length > 0 ||
  outcome.reviewItems.some((item) => Boolean(item.proposedTrack));

function outcomeMeta(outcome: ClientImportOutcome) {
  return {
    title: outcome.title,
    description: outcome.description,
    ...(outcome.coverUrl ? { coverUrl: outcome.coverUrl } : {}),
    result: outcome.result,
  };
}

function parkForReview(jobId: string, outcome: ClientImportOutcome) {
  updateLocalImportJob(
    jobId,
    {
      ...outcomeMeta(outcome),
      status: "awaiting_decision",
      requiresDecision: true,
    },
    outcome.reviewItems,
  );
  useImportStore.setState({
    isPolling: false,
    reviewItems: outcome.reviewItems,
    approvedTracks: outcome.approvedTracks,
  });
  useModalStore.setState({
    importReviewPrefetched: outcome.reviewItems,
    importReviewApprovedTracks: outcome.approvedTracks,
  });
  useModalStore
    .getState()
    .openImportReview(jobId, outcome.reviewItems, outcome.approvedTracks);
}

function failImport(jobId: string, message: string) {
  updateLocalImportJob(jobId, {
    status: "failed",
    error: { code: "IMPORT_FAILED", message },
  });
  useImportStore.setState({ isPolling: false, error: message });
}

/** Runs one client import and mirrors every milestone into the job record. */
async function executeImport(
  url: string,
  job: ImportJob,
  controller: AbortController,
) {
  try {
    const outcome = await runClientImport(url, {
      signal: controller.signal,
      onProgress: (progress) =>
        updateLocalImportJob(job.id, progressPatch(progress)),
    });
    if (controller.signal.aborted) return;

    if (!hasImportCandidates(outcome)) {
      const noMatches = failImportWithNoMatches(job.id);
      useImportStore.setState({ isPolling: false, error: noMatches.message });
      return;
    }

    if (outcome.reviewItems.length > 0) {
      parkForReview(job.id, outcome);
      return;
    }

    updateLocalImportJob(job.id, outcomeMeta(outcome));
    await finalizeLocalImport(
      job.id,
      outcome.approvedTracks,
      outcome.title,
      outcome.description,
      outcome.coverUrl,
    );
    useImportStore.setState({ isPolling: false });
    notifyLibraryChanged();
  } catch (error) {
    if (controller.signal.aborted) return;
    failImport(job.id, errorMessage(error));
  } finally {
    if (activeAbortController === controller) activeAbortController = null;
  }
}

export const useImportStore = create<ActiveImportState>((set, get) => ({
  ...blankImportState(),

  reset: () => {
    cleanupActiveImport();
    set(blankImportState());
  },

  cancelPolling: () => {
    cleanupActiveImport();
    set({ isPolling: false });
  },

  startImport: async (url: string, pendingTrack: TrackDetail | null = null) => {
    get().cancelPolling();

    let source: ImportSource;
    try {
      source = detectImportSource(url);
    } catch (error) {
      set({
        error: errorMessage(error),
        isPolling: false,
        pendingTrack: null,
      });
      throw error;
    }

    const job = createLocalImportJob(source, url.trim());
    const controller = new AbortController();
    activeAbortController = controller;
    set({
      job,
      error: null,
      isPolling: true,
      pendingTrack,
      reviewItems: null,
      approvedTracks: null,
    });
    void executeImport(url, job, controller);
    return job;
  },
}));

onLocalImportJobChange((updated) => {
  const current = useImportStore.getState().job;
  if (!current || current.id !== updated.id) return;
  useImportStore.setState({ job: updated });
});

watchPendingTrackAfterImport(useImportStore);
