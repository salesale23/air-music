import { rethrowIfAborted } from "@air/shared/abort";
import type { SoundCloudApi } from "./api";
import { asArray, asRecord, type JsonRecord } from "@air/shared/json";

/** status tracks the http answer (400 for an id that is not SoundCloud's). */
export class SoundCloudCatalogError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "SoundCloudCatalogError";
  }
}

/** Returns the parsed id, or throws a 400 naming the entity. */
export function requireId(id: string | null, entity: string): string {
  if (!id) throw new SoundCloudCatalogError(`${entity} is not a SoundCloud id.`, 400);
  return id;
}

export async function getJson(
  api: SoundCloudApi,
  path: string,
  params: Record<string, string>,
  signal?: AbortSignal,
): Promise<JsonRecord> {
  const response = await api.request(path, params, { signal });
  if (!response.ok) throw new SoundCloudCatalogError(`SoundCloud ${path} failed.`, response.status);
  const body = asRecord((await response.json()) as unknown);
  if (!body) throw new SoundCloudCatalogError(`SoundCloud ${path} returned no data.`, 502);
  return body;
}

/** First page of a listing; a failed listing reads as empty so the page around it still opens. */
export async function getCollection(
  api: SoundCloudApi,
  path: string,
  limit: string,
  signal?: AbortSignal,
): Promise<unknown[]> {
  try {
    const body = await getJson(api, path, { limit, linked_partitioning: "1" }, signal);
    return asArray(body.collection);
  } catch {
    rethrowIfAborted(signal);
    return [];
  }
}