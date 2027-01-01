import type { ImportJob, ImportReview, Track } from "@/shared/contracts";

export const LOCAL_IMPORT_PREFIX = "local_";

export interface LocalImportHandler {
  getJob(jobId: string): ImportJob | undefined;
  getReview(jobId: string): ImportReview[];
  finalize(
    jobId: string,
    tracks: Track[],
    title?: string,
    description?: string,
    coverUrl?: string,
  ): Promise<{ finalized: boolean }>;
}

let handler: LocalImportHandler | null = null;

export function registerLocalImportHandler(next: LocalImportHandler): void {
  handler = next;
}

export function getLocalImportHandler(): LocalImportHandler {
  const current = handler;
  if (!current) throw new Error("Local import handler is not registered");
  return current;
}
