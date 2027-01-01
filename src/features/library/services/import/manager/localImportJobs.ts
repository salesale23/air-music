import {
  LOCAL_IMPORT_PREFIX,
  registerLocalImportHandler,
} from "@/shared/api/localImports";
import type {
  ImportJob,
  ImportReview,
  ImportSource,
  Track,
} from "@/shared/contracts";
import { finalizeImportedPlaylist } from "./finalizeImport";
import { createTranslatorSync, getStoredLocale } from "@/languages";

interface LocalImportRecord {
  job: ImportJob;
  reviewItems: ImportReview[];
}

type JobListener = (job: ImportJob) => void;

const records = new Map<string, LocalImportRecord>();
const listeners = new Set<JobListener>();

function timestamp(): string {
  return new Date().toISOString();
}

function randomSuffix(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}

function newJobId(): string {
  return `${LOCAL_IMPORT_PREFIX}${randomSuffix()}`;
}

export function createLocalImportJob(
  source: ImportSource,
  sourceUrl: string,
): ImportJob {
  const startedAt = timestamp();
  const job: ImportJob = {
    id: newJobId(),
    source,
    sourceUrl,
    createdAt: startedAt,
    startedAt,
    status: "running",
    requiresDecision: false,
    result: { total: 0, imported: 0, skipped: 0 },
  };
  records.set(job.id, { job, reviewItems: [] });
  return job;
}

export function updateLocalImportJob(
  jobId: string,
  patch: Partial<ImportJob>,
  reviewItems?: ImportReview[],
): ImportJob | undefined {
  const record = records.get(jobId);
  if (!record) return undefined;
  record.job = Object.assign({}, record.job, patch);
  if (reviewItems) record.reviewItems = reviewItems;
  for (const listener of listeners) listener(record.job);
  return record.job;
}

export function onLocalImportJobChange(listener: JobListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const NO_MATCHES_ERROR_CODE = "NO_MATCHES";

function translateImportError(key: string): string {
  return createTranslatorSync(getStoredLocale())(key);
}

function noMatchesMessage(): string {
  return translateImportError("import.error_no_matches_message");
}

export function failImportWithNoMatches(jobId: string): Error {
  const message = noMatchesMessage();
  updateLocalImportJob(jobId, {
    status: "failed",
    error: { code: NO_MATCHES_ERROR_CODE, message },
    finishedAt: timestamp(),
  });
  return new Error(message);
}

function finalizeFailureMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : translateImportError("import.error_save_failed");
}

export async function finalizeLocalImport(
  jobId: string,
  tracks: Track[],
  title?: string,
  description?: string,
  coverUrl?: string,
): Promise<{ finalized: boolean }> {
  const record = records.get(jobId);
  if (!record) throw new Error("Import was not found.");
  if (record.job.status === "completed") return { finalized: true };
  if (!tracks.some((track) => Boolean(track?.id)))
    throw failImportWithNoMatches(jobId);
  const total = record.job.result?.total ?? tracks.length;
  updateLocalImportJob(jobId, { status: "finalizing" });
  try {
    const { playlistId, saved, overLimit } = await finalizeImportedPlaylist(
      title || record.job.title || "Imported playlist",
      description ?? record.job.description,
      tracks,
      coverUrl ?? record.job.coverUrl,
    );
    updateLocalImportJob(
      jobId,
      {
        status: "completed",
        requiresDecision: false,
        playlistId,
        result: {
          total,
          imported: saved,
          skipped: Math.max(0, total - saved),
          overLimit,
        },
        finishedAt: timestamp(),
      },
      [],
    );
    return { finalized: true };
  } catch (error) {
    updateLocalImportJob(jobId, {
      status: "failed",
      error: {
        code: "FINALIZE_FAILED",
        message: finalizeFailureMessage(error),
      },
      finishedAt: timestamp(),
    });
    throw error;
  }
}

registerLocalImportHandler({
  getJob: (jobId) => records.get(jobId)?.job,
  getReview: (jobId) => records.get(jobId)?.reviewItems ?? [],
  finalize: finalizeLocalImport,
});
