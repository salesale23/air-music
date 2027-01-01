import { asArray, asRecord, type JsonRecord } from "@air/shared/json";

/** Readers for InnerTube's run-based text fields. */

export function getRuns(value: unknown): JsonRecord[] {
  const runs = asArray(asRecord(value)?.runs);
  const out: JsonRecord[] = [];
  for (const run of runs) {
    const record = asRecord(run);
    if (record) out.push(record);
  }
  return out;
}

export function getText(value: unknown): string | undefined {
  const record = asRecord(value);
  const simple = record?.simpleText;
  if (typeof simple === "string" && simple.trim()) return simple.trim();
  const joined = getRuns(value)
    .map((run) => (typeof run.text === "string" ? run.text : ""))
    .join("")
    .trim();
  return joined || undefined;
}

export function getBrowseEndpoint(value: unknown): JsonRecord | undefined {
  return asRecord(asRecord(asRecord(value)?.navigationEndpoint)?.browseEndpoint);
}

export function getPageType(endpoint: JsonRecord | undefined): string | undefined {
  const config = asRecord(
    asRecord(endpoint?.browseEndpointContextSupportedConfigs)?.browseEndpointContextMusicConfig,
  );
  return typeof config?.pageType === "string" ? config.pageType : undefined;
}

export function runPageType(run: JsonRecord): string | undefined {
  return getPageType(getBrowseEndpoint(run));
}

export function isArtistPage(pageType: string | undefined): boolean {
  return pageType === "MUSIC_PAGE_TYPE_ARTIST" || pageType === "MUSIC_PAGE_TYPE_USER_CHANNEL";
}

export function runsToArtists(
  runs: JsonRecord[],
  accept: (pageType: string | undefined) => boolean = isArtistPage,
): { id: string; name: string }[] {
  const artists: { id: string; name: string }[] = [];
  for (const run of runs) {
    const endpoint = getBrowseEndpoint(run);
    const name = typeof run.text === "string" ? run.text.trim() : "";
    if (accept(getPageType(endpoint)) && typeof endpoint?.browseId === "string" && name) {
      artists.push({ id: endpoint.browseId, name });
    }
  }
  return artists;
}

export function runsToAlbum(runs: JsonRecord[]): { id: string; title: string } | undefined {
  const albumRun = runs.find((run) => runPageType(run) === "MUSIC_PAGE_TYPE_ALBUM");
  const endpoint = albumRun ? getBrowseEndpoint(albumRun) : undefined;
  if (typeof endpoint?.browseId === "string" && typeof albumRun?.text === "string") {
    return { id: endpoint.browseId, title: albumRun.text };
  }
  return undefined;
}

export function yearFromRuns(value: unknown): number | undefined {
  for (const run of getRuns(value)) {
    if (typeof run.text === "string" && /^\d{4}$/.test(run.text)) return Number(run.text);
  }
  return undefined;
}