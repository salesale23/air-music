import { asRecord, findFirst, trimmedString } from "@air/shared/json";
import type { InnertubeRequest } from "../client";
import { rethrowIfAborted } from "@air/shared/abort";

function tokenOfEndpoint(endpoint: unknown): string | undefined {
  return trimmedString(asRecord(asRecord(endpoint)?.continuationCommand)?.token);
}

export function extractInnertubeContinuationToken(body: unknown): string | undefined {
  return (
    tokenOfEndpoint(findFirst(body, "continuationItemRenderer")?.continuationEndpoint) ??
    trimmedString(findFirst(body, "continuationCommand")?.token) ??
    tokenOfEndpoint(findFirst(body, "continuationEndpoint")) ??
    trimmedString(findFirst(body, "nextContinuationData")?.continuation) ??
    trimmedString(findFirst(body, "reloadContinuationData")?.continuation)
  );
}

export async function fetchInnertubeContinuation(
  request: InnertubeRequest,
  token: string,
  signal?: AbortSignal,
): Promise<unknown> {
  try {
    return await request("browse", { continuation: token }, { signal });
  } catch {
    rethrowIfAborted(signal);
    return undefined;
  }
}