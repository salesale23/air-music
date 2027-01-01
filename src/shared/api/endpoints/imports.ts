import { ApiError } from "../apiError";
import { getLocalImportHandler } from "../localImports";
import type {
  ImportJob,
  ImportReview,
  ImportReviewDecision,
  Track,
} from "@/shared/contracts";

function decisionIds(
  decisions: ImportReviewDecision[],
  decision: ImportReviewDecision["decision"],
): string[] {
  return decisions
    .filter((entry) => entry.decision === decision)
    .map((entry) => entry.reviewId);
}

export const importsApi = {
  getPlaylistImport(importId: string): Promise<ImportJob> {
    const handler = getLocalImportHandler();
    const job = handler.getJob(importId);
    if (job) return Promise.resolve(job);
    return Promise.reject(new ApiError(404, "Import was not found."));
  },

  getPlaylistImportReview(
    importId: string,
  ): Promise<{ items: ImportReview[] }> {
    const items = getLocalImportHandler().getReview(importId);
    return Promise.resolve({ items });
  },

  decidePlaylistImportReview(
    importId: string,
    decisions: ImportReviewDecision[],
    tracks?: Track[],
    title?: string,
    description?: string,
    coverUrl?: string,
  ): Promise<{ approved: string[]; denied: string[]; finalized?: boolean }> {
    return getLocalImportHandler()
      .finalize(importId, tracks ?? [], title, description, coverUrl)
      .then(({ finalized }) => ({
        approved: decisionIds(decisions, "approve"),
        denied: decisionIds(decisions, "deny"),
        finalized,
      }));
  },

  skipPlaylistImportReview(
    importId: string,
    tracks?: Track[],
    title?: string,
    description?: string,
    coverUrl?: string,
  ): Promise<{ denied: "all"; finalized: boolean }> {
    return getLocalImportHandler()
      .finalize(importId, tracks ?? [], title, description, coverUrl)
      .then(({ finalized }) => ({ denied: "all" as const, finalized }));
  },
};
