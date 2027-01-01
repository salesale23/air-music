import {
  asArray,
  asRecord,
  numberValue,
  stringValue,
} from "@/shared/utils/json";
import type { LyricsCandidate } from "@/shared/contracts/lyrics";
import type { GeniusHint } from "./geniusLyrics";
import {
  LYRICS_USER_AGENT as UA,
  stripTitleVersion as stripVersion,
} from "./hintMatch";

/**
 * Lyrica's provider order, run entirely in the renderer: Air queries the same
 * public lyric APIs Lyrica aggregates (LRCLIB, Lrcmux, NetEase, ChartLyrics,
 * lyrics.ovh) directly. No Python server; Genius stays the plain fallback.
 */

const LRCLIB_BASE = "https://lrclib.net/api";
const LRCMUX_BASE = "https://api.lrcmux.dev/get";
const NETEASE_SEARCH_BASE = "https://music.163.com/api/cloudsearch/pc";
const NETEASE_LYRIC_BASE = "https://music.163.com/api/song/lyric";
const CHARTLYRICS_BASE =
  "https://api.chartlyrics.com/apiv1.asmx/SearchLyricDirect";
const LYRICS_OVH = "https://api.lyrics.ovh/v1";

const DEFAULT_LINE_MS = 4000;
const LAST_LINE_MS = 4000;
const LRC_ROW = /^\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/;
const LRC_BREAK = /\r?\n/;

export interface TimedLine {
  text: string;
  startMs: number;
  endMs: number;
  words?: { text: string; start: number; end: number }[];
}

type SyncLevel = "word" | "line" | "plain";

export interface LyricaResult {
  source: string;
  artist: string;
  title: string;
  timed?: TimedLine[];
  plain?: string;
  syncLevel: SyncLevel;
  durationMs?: number;
}

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/s+/g, " ")
    .trim();
}

function relatedTexts(left: string, right: string): boolean {
  return left === right || left.includes(right) || right.includes(left);
}

function relatedArtists(found: string, wanted: string): boolean {
  if (!wanted) return true;
  if (relatedTexts(found, wanted)) return true;
  return wanted
    .split(" ")
    .some((part) => part.length > 2 && found.includes(part));
}

function matches(title: string, artist: string, hint: GeniusHint): boolean {
  const wantedTitle = norm(stripVersion(hint.title));
  const foundTitle = norm(title);
  if (!wantedTitle || !foundTitle) return false;
  if (!relatedTexts(foundTitle, wantedTitle)) return false;
  return relatedArtists(norm(artist), norm(hint.artist));
}

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

function fmtTime(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const centis = Math.floor((ms % 1000) / 10);
  return (
    twoDigits(minutes) + ":" + twoDigits(seconds) + "." + twoDigits(centis)
  );
}

function lineStamp(ms: number): string {
  return "[" + fmtTime(ms) + "]";
}

export function timedToLrc(lines: TimedLine[]): string {
  return lines.map((line) => lineStamp(line.startMs) + line.text).join("\n");
}

function renderTimedLine(line: TimedLine): string {
  const head = lineStamp(line.startMs);
  if (!line.words || line.words.length === 0) return head + line.text;
  const body = line.words
    .map((word) => "<" + fmtTime(word.start) + ">" + word.text)
    .join("");
  return head + body;
}

export function timedToWordLrc(lines: TimedLine[]): string | null {
  if (!lines.some((line) => line.words && line.words.length > 0)) return null;
  return lines.map(renderTimedLine).join("\n");
}

const JSON_HEADERS = { accept: "application/json", "user-agent": UA } as const;

async function request(url: string, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(url, { headers: JSON_HEADERS, signal });
  if (!res.ok) throw new Error("http " + res.status);
  return res;
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const res = await request(url, signal);
  return res.json();
}

async function fetchText(url: string, signal?: AbortSignal): Promise<string> {
  const res = await request(url, signal);
  return res.text();
}

// LRCLIB: synced LRC first, plain text as fallback
export function parseLrclibResult(json: unknown): LyricaResult | null {
  const rec = asRecord(json);
  if (!rec) return null;
  const syncedRaw = stringValue(rec["syncedLyrics"]) ?? "";
  const plainRaw = stringValue(rec["plainLyrics"]) ?? "";
  const hasSynced = syncedRaw.trim().length > 0;
  const trimmedPlain = plainRaw.trim();
  if (!hasSynced && !trimmedPlain) return null;
  const duration = numberValue(rec["duration"]) ?? 0;
  const result: LyricaResult = {
    source: "lrclib",
    artist: stringValue(rec["artistName"]) ?? "",
    title: stringValue(rec["trackName"]) ?? "",
    plain: trimmedPlain || undefined,
    timed: hasSynced ? parseLrcText(syncedRaw) : undefined,
    syncLevel: hasSynced ? "line" : "plain",
    durationMs: duration > 0 ? duration * 1000 : undefined,
  };
  return result;
}

function lrcRowStart(parts: RegExpMatchArray): number {
  const minutes = Number(parts[1]) * 60000;
  const seconds = Number(parts[2]) * 1000;
  const fraction = parts[3] ? Math.round(Number(parts[3].padEnd(3, "0"))) : 0;
  return minutes + seconds + fraction;
}

export function parseLrcText(lrc: string): TimedLine[] {
  const rows: TimedLine[] = [];
  for (const raw of lrc.split(LRC_BREAK)) {
    const parts = raw.match(LRC_ROW);
    if (!parts) continue;
    const text = parts[4].trim();
    if (!text) continue;
    const startMs = lrcRowStart(parts);
    rows.push({ text, startMs, endMs: startMs });
  }
  rows.sort((left, right) => left.startMs - right.startMs);
  for (let index = 0; index < rows.length; index++) {
    const following = rows[index + 1];
    rows[index].endMs = following
      ? following.startMs
      : rows[index].startMs + LAST_LINE_MS;
  }
  return rows;
}

async function fetchLrclib(
  hint: GeniusHint,
  signal?: AbortSignal,
): Promise<LyricaResult | null> {
  const params = new URLSearchParams({
    track_name: stripVersion(hint.title),
    artist_name: hint.artist,
  });
  const search = await fetchJson(LRCLIB_BASE + "/search?" + params, signal);
  const hits: LyricaResult[] = [];
  for (const entry of asArray(search)) {
    const parsed = parseLrclibResult(entry);
    if (parsed) hits.push(parsed);
  }
  const fitting = hits.find((item) => matches(item.title, item.artist, hint));
  return fitting ?? hits[0] ?? null;
}

// Lrcmux: line and word sync (KuGou / Musixmatch upstream). Never send
// sources=musixmatch here: the live API rejects it with a 400.
function lrcmuxWordList(source: unknown): TimedLine["words"] {
  const result: NonNullable<TimedLine["words"]> = [];
  for (const entry of asArray(source)) {
    const word = asRecord(entry);
    if (!word) continue;
    const text = stringValue(word["text"]) ?? stringValue(word["word"]) ?? "";
    const start = numberValue(word["start"]);
    if (!text || start === undefined) continue;
    const end = numberValue(word["end"]);
    result.push({ text, start, end: end ?? start });
  }
  return result;
}

export function parseLrcmuxResult(json: unknown): LyricaResult | null {
  const rec = asRecord(json);
  if (!rec) return null;
  const track = asRecord(rec["track"]);
  const plainRows: string[] = [];
  const lines: TimedLine[] = [];
  for (const raw of asArray(rec["lines"])) {
    const row = asRecord(raw);
    if (!row) continue;
    const text = stringValue(row["text"]) ?? "";
    plainRows.push(text + "\n");
    const start = numberValue(row["start"]);
    if (start === undefined) continue;
    const end = numberValue(row["end"]);
    const words = lrcmuxWordList(row["words"]);
    const line: TimedLine = {
      text,
      startMs: start,
      endMs: end ?? start + DEFAULT_LINE_MS,
      ...(words && words.length ? { words } : {}),
    };
    lines.push(line);
  }
  const plain = plainRows.join("");
  if (!plain.trim()) return null;
  const wordsFound = lines.some((line) => line.words && line.words.length > 0);
  const duration = numberValue(track?.["duration"]) ?? 0;
  const syncLevel: SyncLevel = wordsFound
    ? "word"
    : lines.length
      ? "line"
      : "plain";
  return {
    source: "lrcmux",
    artist: stringValue(track?.["artist"]) ?? "",
    title: stringValue(track?.["title"]) ?? "",
    plain: plain.trim(),
    timed: lines.length ? lines : undefined,
    syncLevel,
    durationMs: duration > 0 ? duration * 1000 : undefined,
  };
}

async function fetchLrcmux(
  hint: GeniusHint,
  level: "word" | "line",
  signal?: AbortSignal,
): Promise<LyricaResult | null> {
  const params = new URLSearchParams({
    artist: hint.artist,
    title: stripVersion(hint.title),
    format: "json",
    level,
  });
  const data = parseLrcmuxResult(
    await fetchJson(LRCMUX_BASE + "?" + params, signal),
  );
  if (!data) return null;
  if (data.syncLevel !== "plain" || !data.title) return data;
  return matches(data.title, data.artist, hint) ? data : null;
}

// NetEase: search for the song, then read its LRC
function neteaseArtists(song: Record<string, unknown>): string {
  return asArray(song["artists"])
    .map((entry) => stringValue(asRecord(entry)?.["name"]) ?? "")
    .filter(Boolean)
    .join(" ");
}

async function fetchNetease(
  hint: GeniusHint,
  signal?: AbortSignal,
): Promise<LyricaResult | null> {
  const keywords = [hint.artist, stripVersion(hint.title)]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (!keywords) return null;
  const searchParams = new URLSearchParams({
    type: "1",
    s: keywords,
    limit: "5",
  });
  const search = await fetchJson(
    NETEASE_SEARCH_BASE + "?" + searchParams,
    signal,
  );
  const songs = asArray(asRecord(asRecord(search)?.["result"])?.["songs"]);
  for (const raw of songs) {
    const song = asRecord(raw);
    const id = numberValue(song?.["id"]);
    if (id === undefined) continue;
    const name = stringValue(song?.["name"]) ?? "";
    const artists = neteaseArtists(song ?? {});
    if (!matches(name, artists, hint)) continue;
    const lyricParams = new URLSearchParams({
      id: String(id),
      lv: "-1",
      kv: "-1",
      tv: "-1",
    });
    const lyricJson = await fetchJson(
      NETEASE_LYRIC_BASE + "?" + lyricParams,
      signal,
    );
    const lrc =
      stringValue(asRecord(asRecord(lyricJson)?.["lrc"])?.["lyric"]) ?? "";
    if (!lrc.trim()) continue;
    const timed = parseLrcText(lrc);
    const result: LyricaResult = {
      source: "netease",
      artist: artists,
      title: name,
      timed: timed.length ? timed : undefined,
      syncLevel: timed.length ? "line" : "plain",
      plain: timed.length ? undefined : lrc.trim(),
    };
    return result;
  }
  return null;
}

// ChartLyrics: plain text inside a small XML document
async function fetchChartLyrics(
  hint: GeniusHint,
  signal?: AbortSignal,
): Promise<LyricaResult | null> {
  const params = new URLSearchParams({
    artist: hint.artist,
    song: stripVersion(hint.title),
  });
  const xml = await fetchText(CHARTLYRICS_BASE + "?" + params, signal);
  const lyricTag = xml.match(/<Lyric>([\s\S]*?)<\/Lyric>/);
  const text =
    lyricTag?.[1]
      ?.replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim() ?? "";
  if (!text) return null;
  const a = xml.match(/<LyricArtist>([\s\S]*?)<\/LyricArtist>/)?.[1] ?? hint.artist;
  const s = xml.match(/<LyricSong>([\s\S]*?)<\/LyricSong>/)?.[1] ?? hint.title;
  return { source: "chartlyrics", artist: a, title: s, plain: text, syncLevel: "plain" };
}

// --- lyrics.ovh: plain JSON ---
async function fetchLyricsOvh(hint: GeniusHint, signal?: AbortSignal): Promise<LyricaResult | null> {
  const url = LYRICS_OVH + "/" + encodeURIComponent(hint.artist) + "/" + encodeURIComponent(stripVersion(hint.title));
  const data = asRecord(await fetchJson(url, signal));
  const text = (stringValue(data?.["lyrics"]) ?? "").trim();
  if (!text) return null;
  return { source: "lyrics.ovh", artist: hint.artist, title: stripVersion(hint.title), plain: text, syncLevel: "plain" };
}

const PROVIDER_LABELS: Record<string, string> = {
  lrclib: "LRCLIB",
  lrcmux: "Lrcmux",
  netease: "NetEase",
  chartlyrics: "ChartLyrics",
};

export function lyricaToCandidate(r: LyricaResult, hint: GeniusHint): LyricsCandidate {
  const providerName = PROVIDER_LABELS[r.source] ?? "lyrics.ovh";
  if (r.timed && r.timed.length > 0) {
    const isWord = r.syncLevel === "word";
    const wordLrc = isWord ? timedToWordLrc(r.timed) : null;
    const content = wordLrc ?? timedToLrc(r.timed);
    return {
      provider: isWord ? "Lyrica · " + providerName : providerName,
      contentKind: isWord ? "word_synced" : "line_synced",
      syncLevel: isWord ? "word_level" : "line_level",
      lyrics: { format: "lrc", content },
      quality: { total: isWord ? 92 : 88, match: 86, content: 84, sync: isWord ? 92 : 84, source: 75, reasons: ["lyrica:" + r.source] },
      matchedTrack: { title: r.title || hint.title, artists: r.artist ? [r.artist] : [], durationMs: r.durationMs ?? hint.durationMs },
    };
  }
  return {
    provider: providerName,
    contentKind: "plain",
    syncLevel: "plain",
    lyrics: { format: "plain", content: r.plain ?? "" },
    quality: { total: 50, match: 80, content: 70, sync: 0, source: 60, reasons: ["lyrica:" + r.source] },
    matchedTrack: { title: r.title || hint.title, artists: r.artist ? [r.artist] : [], durationMs: r.durationMs ?? hint.durationMs },
  };
}

/**
 * Lyrica controller, client-side (Lyrica's fallback order):
 * word sync (Lrcmux) -> LRCLIB synced -> NetEase synced ->
 * LRCLIB/Lrcmux plain -> ChartLyrics -> lyrics.ovh.
 * Returns the best synced result first; plain only if nothing synced.
 */
export async function fetchLyricaLyrics(hint: GeniusHint, signal?: AbortSignal): Promise<LyricsCandidate | null> {
  const title = stripVersion(hint.title).trim();
  if (!title || !hint.artist.trim()) return null;
  const synced: Array<() => Promise<LyricaResult | null>> = [
    () => fetchLrcmux(hint, "word", signal),
    () => fetchLrclib(hint, signal),
    () => fetchNetease(hint, signal),
    () => fetchLrcmux(hint, "line", signal),
  ];
  let plainFallback: LyricaResult | null = null;
  for (const step of synced) {
    try {
      const r = await step();
      if (!r) continue;
      if (r.timed && r.timed.length > 0) return lyricaToCandidate(r, hint);
      if (!plainFallback && r.plain) plainFallback = r;
    } catch { /* provider down: next in chain */ }
    if (signal?.aborted) return null;
  }
  for (const step of [fetchChartLyrics, fetchLyricsOvh]) {
    try {
      const r = await step(hint, signal);
      if (r?.plain) return lyricaToCandidate(r, hint);
    } catch { /* next */ }
    if (signal?.aborted) return null;
  }
  return plainFallback ? lyricaToCandidate(plainFallback, hint) : null;
}

export type LyricsProviderId = "lrcmux" | "lrclib" | "netease" | "chartlyrics" | "lyrics.ovh" | "synced" | "genius";

export interface LyricsProviderDef { id: LyricsProviderId; label: string; fetch: (hint: GeniusHint, signal?: AbortSignal) => Promise<LyricsCandidate | null> }

/** How each single-provider fetch runs on its own; "synced" and "genius" are handled elsewhere. */
const PROVIDER_RUNNERS: Partial<
  Record<LyricsProviderId, (hint: GeniusHint, signal?: AbortSignal) => Promise<LyricaResult | null>>
> = {
  lrcmux: (hint, signal) => fetchLrcmux(hint, "word", signal),
  lrclib: fetchLrclib,
  netease: fetchNetease,
  chartlyrics: fetchChartLyrics,
  "lyrics.ovh": fetchLyricsOvh,
};

async function fetchLyricaProvider(id: LyricsProviderId, hint: GeniusHint, signal?: AbortSignal): Promise<LyricsCandidate | null> {
  const run = PROVIDER_RUNNERS[id];
  if (!run) return null;
  const r = await run(hint, signal);
  return r ? lyricaToCandidate(r, hint) : null;
}

export async function fetchLyricsFromProvider(id: string, hint: GeniusHint, signal?: AbortSignal): Promise<LyricsCandidate | null> {
  switch (id) {
    case "lrcmux": case "Lrcmux": case "Lyrica": case "musixmatch": case "Musixmatch": return fetchLyricaProvider("lrcmux", hint, signal);
    case "lrclib": case "LRCLIB": return fetchLyricaProvider("lrclib", hint, signal);
    case "netease": case "NetEase": return fetchLyricaProvider("netease", hint, signal);
    case "chartlyrics": case "ChartLyrics": return fetchLyricaProvider("chartlyrics", hint, signal);
    case "lyrics.ovh": return fetchLyricaProvider("lyrics.ovh", hint, signal);
    default: return null;
  }
}

export const LYRICS_PROVIDER_CHAIN: LyricsProviderId[] = ["lrcmux", "lrclib", "netease", "chartlyrics", "lyrics.ovh", "synced", "genius"];

export const KNOWN_LYRICS_PROVIDERS: LyricsProviderDef[] = [
  { id: "lrcmux", label: "Lrcmux", fetch: (h, s) => fetchLyricaProvider("lrcmux", h, s) },
  { id: "lrclib", label: "LRCLIB", fetch: (h, s) => fetchLyricaProvider("lrclib", h, s) },
  { id: "netease", label: "NetEase", fetch: (h, s) => fetchLyricaProvider("netease", h, s) },
  { id: "chartlyrics", label: "ChartLyrics", fetch: (h, s) => fetchLyricaProvider("chartlyrics", h, s) },
  { id: "lyrics.ovh", label: "lyrics.ovh", fetch: (h, s) => fetchLyricaProvider("lyrics.ovh", h, s) },
  { id: "synced", label: "Synced", fetch: () => Promise.resolve(null) },
  { id: "genius", label: "Genius", fetch: () => Promise.resolve(null) },
];

/** Automatic fallback: query providers in chain order until one returns usable lyrics. Genius/synced are appended by the caller (playerEngine) via its own fetchers, or passed in `extra`. */
export async function fetchLyricsWithFallback(hint: GeniusHint, signal?: AbortSignal, extra?: Partial<Record<LyricsProviderId, (h: GeniusHint, s?: AbortSignal) => Promise<LyricsCandidate | null>>>): Promise<LyricsCandidate | null> {
  let plainFallback: LyricsCandidate | null = null;
  for (const id of LYRICS_PROVIDER_CHAIN) {
    if (signal?.aborted) return null;
    try {
      const fn = extra?.[id] ?? (id === "synced" || id === "genius" ? undefined : (h: GeniusHint, s?: AbortSignal) => fetchLyricaProvider(id, h, s));
      if (!fn) continue;
      const c = await fn(hint, signal);
      if (!c) continue;
      if (c.contentKind !== "plain" && c.syncLevel !== "plain") return c;
      if (!plainFallback) plainFallback = c;
    } catch { /* provider miss/down: keep querying the next provider */ }
  }
  return plainFallback;
}

/** Fire every provider at once; onCandidate runs as each one lands. Dedupe by provider name keeps the better candidate. */
export async function fetchLyricsInParallel(
  hint: GeniusHint,
  signal?: AbortSignal,
  extra?: Partial<Record<LyricsProviderId, (h: GeniusHint, s?: AbortSignal) => Promise<LyricsCandidate | null>>>,
  onCandidate?: (c: LyricsCandidate) => void,
): Promise<LyricsCandidate[]> {
  const seen = new Map<string, LyricsCandidate>();
  const jobs: Array<Promise<LyricsCandidate | null>> = [];
  const push = (job: Promise<LyricsCandidate | null>) => jobs.push(job.then((c) => { if (c) { const k = c.provider.toLowerCase().trim(); const prev = seen.get(k); if (!prev || c.syncLevel !== "plain" && prev.syncLevel === "plain" || c.quality.total > prev.quality.total) seen.set(k, c); onCandidate?.(seen.get(k) ?? c); } return c; }).catch(() => null));
  const run = (fn?: (h: GeniusHint, s?: AbortSignal) => Promise<LyricsCandidate | null>) => { if (fn) push(Promise.resolve().then(() => fn(hint, signal))); };
  run((h, s) => fetchLyricaProvider("lrcmux", h, s));
  run((h, s) => fetchLyricaProvider("lrclib", h, s));
  run((h, s) => fetchLyricaProvider("netease", h, s));
  run((h, s) => fetchLyricaProvider("chartlyrics", h, s));
  run((h, s) => fetchLyricaProvider("lyrics.ovh", h, s));
  run(async (h, s) => { const r = await fetchLrcmux(h, "line", s); return r ? lyricaToCandidate(r, h) : null; });
  if (extra?.synced) run(extra.synced);
  if (extra?.genius) run(extra.genius);
  await Promise.allSettled(jobs);
  return [...seen.values()];
}

