import { asArray, asRecord, recordAt, stringValue } from "@/shared/utils/json";
import type { LyricsCandidate } from "@/shared/contracts/lyrics";
import {
  LYRICS_USER_AGENT as UA,
  normalizeLyricsText as norm,
  stripTitleVersion as stripVersion,
} from "./hintMatch";

export interface GeniusHint {
  title: string;
  artist: string;
  durationMs?: number;
}

export interface GeniusHit {
  id: number;
  title: string;
  artist: string;
  path: string;
  url: string;
}

const GENIUS_ORIGIN = "https://genius.com";
const SEARCH_URL = "https://genius.com/api/search/multi?q=";
const LYRICS_MARKER = "data-lyrics-container=";
const LYRICS_BLOCK = /data-lyrics-container="true"[^>]*>([\s\S]*?)<\/div>/g;
const MIN_PLAIN_LENGTH = 20;
const MAX_BLOCKS = 40;
const SCORE_THRESHOLD = 4;

const NAMED_HTML: Record<string, string> = {
  quot: String.fromCharCode(34),
  apos: String.fromCharCode(39),
  lt: "<",
  gt: ">",
  amp: "&",
  nbsp: " ",
};

const BR_TO_BREAK = /<br\s*\/?>/gi;
const CLOSING_P_TO_BREAK = /<\/p>/gi;
const ANY_TAG = /<[^>]*>/g;
const MANY_BREAKS = /\n{3,}/g;
const CREDIT_LINE = /^\s*\[.*(contributors|embed)\b/i;
const CONTRIBUTOR_MENTION = /contributors/i;

/** title similarity between a hit and the wanted title, in points */
function titleScore(hitTitle: string, wantedTitle: string): number {
  if (hitTitle === wantedTitle) return SCORE_THRESHOLD;
  const related =
    hitTitle.includes(wantedTitle) || wantedTitle.includes(hitTitle);
  return related ? 2 : 0;
}

/** artist similarity in points, including a loose single-word overlap check */
function artistScore(hitArtist: string, wantedArtist: string): number {
  if (!wantedArtist) return 0;
  if (
    hitArtist === wantedArtist ||
    hitArtist.includes(wantedArtist) ||
    wantedArtist.includes(hitArtist)
  ) {
    return SCORE_THRESHOLD;
  }
  const sharesWord = wantedArtist
    .split(" ")
    .some((word) => word.length > 2 && hitArtist.includes(word));
  return sharesWord ? 1 : 0;
}

export function pickBestGeniusHit(
  hits: GeniusHit[],
  hint: GeniusHint,
): GeniusHit | null {
  const wantedArtist = norm(hint.artist);
  const wantedTitle = norm(stripVersion(hint.title));
  let best: GeniusHit | null = null;
  let highScore = -1;
  for (const hit of hits) {
    const total =
      titleScore(norm(hit.title), wantedTitle) +
      artistScore(norm(hit.artist), wantedArtist);
    if (total > highScore) {
      highScore = total;
      best = hit;
    }
  }
  return highScore >= SCORE_THRESHOLD ? best : null;
}

function hitFromResult(result: Record<string, unknown>): GeniusHit | null {
  const id = typeof result["id"] === "number" ? result["id"] : undefined;
  const path = stringValue(result["path"]);
  if (id === undefined || !path) return null;
  const primary = recordAt(result, "primary_artist");
  const artistName =
    stringValue(primary ? primary["name"] : undefined) ??
    stringValue(result["artist_names"]) ??
    "";
  return {
    id,
    title: stringValue(result["title"]) ?? "",
    artist: artistName,
    path,
    url: stringValue(result["url"]) ?? GENIUS_ORIGIN + path,
  };
}

export function parseGeniusSearch(json: unknown): GeniusHit[] {
  const response = recordAt(json, "response");
  const sections = asArray(response ? response["sections"] : undefined);
  const found: GeniusHit[] = [];
  for (const section of sections) {
    const record = asRecord(section);
    const listed = asArray(record ? record["hits"] : undefined);
    for (const entry of listed) {
      const result = recordAt(asRecord(entry), "result");
      if (!result) continue;
      const hit = hitFromResult(result);
      if (hit) found.push(hit);
    }
  }
  return found;
}

function decodeEntities(text: string): string {
  const withNumerics = text
    .replace(/&#x([0-9a-f]+);/gi, (_whole, hex) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_whole, decimal) =>
      String.fromCodePoint(parseInt(decimal, 10)),
    );
  return withNumerics.replace(
    /&(quot|apos|lt|gt|amp|nbsp);/g,
    (whole, name: string) => NAMED_HTML[name] ?? whole,
  );
}

function blockInnerText(blockHtml: string): string {
  return blockHtml
    .replace(BR_TO_BREAK, "\n")
    .replace(CLOSING_P_TO_BREAK, "\n")
    .replace(ANY_TAG, "");
}

function tidyLyricsText(raw: string): string {
  const decoded = decodeEntities(raw).replace(MANY_BREAKS, "\n\n").trim();
  const withoutCredits = decoded
    .split("\n")
    .filter((line) => !CREDIT_LINE.test(line))
    .join("\n")
    .trim();
  return withoutCredits
    .split("\n")
    .filter((line) => !CONTRIBUTOR_MENTION.test(line) && line.trim() !== "")
    .join("\n")
    .trim();
}

export function extractGeniusHtmlLyrics(html: string): string | null {
  const start = html.indexOf(LYRICS_MARKER);
  if (start < 0) return null;
  const tail = html.slice(start);
  const chunks: string[] = [];
  LYRICS_BLOCK.lastIndex = 0;
  let match: RegExpExecArray | null;
  let seen = 0;
  while ((match = LYRICS_BLOCK.exec(tail)) !== null && seen < MAX_BLOCKS) {
    seen += 1;
    chunks.push(blockInnerText(match[1]));
  }
  if (chunks.length === 0) return null;
  const cleaned = tidyLyricsText(chunks.join("\n"));
  return cleaned.length > MIN_PLAIN_LENGTH ? cleaned : null;
}

function lrcTimestamp(t: number): string {
  const minutes = String(Math.floor(t / 60000)).padStart(2, "0");
  const seconds = String(Math.floor((t % 60000) / 1000)).padStart(2, "0");
  const centis = String(Math.floor((t % 1000) / 10)).padStart(2, "0");
  return "[" + minutes + ":" + seconds + "." + centis + "]";
}

export function geniusPlainToLrc(plain: string, durationMs?: number): string {
  const lines = plain.split("\n");
  const total = durationMs && durationMs > 0 ? durationMs : 0;
  const step =
    total > 0 && lines.length > 0 ? Math.floor(total / lines.length) : 4000;
  const stamped: string[] = [];
  let cursor = 0;
  for (const line of lines) {
    stamped.push(lrcTimestamp(cursor) + line);
    cursor += step;
  }
  return stamped.join("\n");
}

const GENIUS_PLAIN_QUALITY = {
  total: 40,
  match: 80,
  content: 70,
  sync: 0,
  source: 50,
  reasons: ["genius-direct"],
} as const;

const GENIUS_TIMED_QUALITY = {
  total: 40,
  match: 80,
  content: 70,
  sync: 40,
  source: 50,
  reasons: ["genius-direct"],
} as const;

export function toGeniusCandidate(
  plain: string,
  hint: GeniusHint,
  useLrc: boolean,
): LyricsCandidate {
  const content = useLrc ? geniusPlainToLrc(plain, hint.durationMs) : plain;
  const matchedTrack = {
    title: hint.title,
    artists: hint.artist ? [hint.artist] : [],
    durationMs: hint.durationMs,
  };
  if (useLrc) {
    return {
      provider: "Genius",
      contentKind: "line_synced",
      syncLevel: "line_level",
      lyrics: { format: "lrc", content },
      quality: {
        ...GENIUS_TIMED_QUALITY,
        reasons: [...GENIUS_TIMED_QUALITY.reasons],
      },
      matchedTrack,
    };
  }
  return {
    provider: "Genius",
    contentKind: "plain",
    syncLevel: "plain",
    lyrics: { format: "plain", content },
    quality: {
      ...GENIUS_PLAIN_QUALITY,
      reasons: [...GENIUS_PLAIN_QUALITY.reasons],
    },
    matchedTrack,
  };
}

function geniusHeaders(accept: string): Record<string, string> {
  return { accept, "user-agent": UA };
}

export async function fetchGeniusLyrics(
  hint: GeniusHint,
  signal?: AbortSignal,
): Promise<LyricsCandidate | null> {
  const query = [hint.artist, stripVersion(hint.title)]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (!query) return null;
  try {
    const searchResponse = await fetch(SEARCH_URL + encodeURIComponent(query), {
      headers: geniusHeaders("application/json"),
      signal,
    });
    if (!searchResponse.ok) return null;
    const hit = pickBestGeniusHit(
      parseGeniusSearch(await searchResponse.json()),
      hint,
    );
    if (!hit) return null;
    const pageResponse = await fetch(hit.url, {
      headers: geniusHeaders("text/html"),
      signal,
    });
    if (!pageResponse.ok) return null;
    const plain = extractGeniusHtmlLyrics(await pageResponse.text());
    return plain ? toGeniusCandidate(plain, hint, false) : null;
  } catch {
    return null;
  }
}
