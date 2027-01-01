
import { asArray, asRecord, numberValue, stringValue } from "@/shared/utils/json";
import type { LyricsCandidate } from "@/shared/contracts/lyrics";
import type { GeniusHint } from "./geniusLyrics";
import {
  LYRICS_USER_AGENT as UA,
  normalizeLyricsText as norm,
  stripTitleVersion as stripVersion,
} from "./hintMatch";

export interface SyncedHit {
  trackName: string;
  artistName: string;
  albumName: string;
  durationSec: number;
  syncedLyrics: string;
  plainLyrics: string;
}

const API = "https://lrclib.net/api";

export function parseLrcLibSearch(json: unknown): SyncedHit[] {
  const out: SyncedHit[] = [];
  for (const raw of asArray(json)) {
    const rec = asRecord(raw);
    if (!rec) continue;
    const synced = stringValue(rec["syncedLyrics"]) ?? "";
    const plain = stringValue(rec["plainLyrics"]) ?? "";
    const title = stringValue(rec["trackName"]) ?? "";
    const artist = stringValue(rec["artistName"]) ?? "";
    if (!title || !artist || (!synced.trim() && !plain.trim())) continue;
    out.push({
      trackName: title,
      artistName: artist,
      albumName: stringValue(rec["albumName"]) ?? "",
      durationSec: numberValue(rec["duration"]) ?? 0,
      syncedLyrics: synced,
      plainLyrics: plain,
    });
  }
  return out;
}

export function pickBestSyncedHit(hits: SyncedHit[], hint: GeniusHint): SyncedHit | null {
  const artist = norm(hint.artist);
  const title = norm(stripVersion(hint.title));
  let best: SyncedHit | null = null;
  let bestScore = -1;
  for (const hit of hits) {
    let score = 0;
    const ht = norm(hit.trackName);
    if (ht === title) score += 4;
    else if (title && (ht.includes(title) || title.includes(ht))) score += 2;
    const ha = norm(hit.artistName);
    if (artist && (ha === artist || ha.includes(artist) || artist.includes(ha))) score += 4;
    if (hit.syncedLyrics.trim()) score += 2;
    if (hint.durationMs && hint.durationMs > 0 && hit.durationSec > 0) {
      const diff = Math.abs(hit.durationSec * 1000 - hint.durationMs);
      if (diff < 3000) score += 2;
      else if (diff < 10000) score += 1;
    }
    if (score > bestScore) { bestScore = score; best = hit; }
  }
  return bestScore >= 6 ? best : null;
}

export function toSyncedCandidate(hit: SyncedHit, hint: GeniusHint): LyricsCandidate {
  const hasSync = hit.syncedLyrics.trim().length > 0;
  const content = hasSync ? hit.syncedLyrics : hit.plainLyrics;
  return {
    provider: hasSync ? "Synced" : "LRCLIB",
    contentKind: hasSync ? "line_synced" : "plain",
    syncLevel: hasSync ? "line_level" : "plain",
    lyrics: { format: hasSync ? "lrc" : "plain", content: content },
    quality: { total: hasSync ? 85 : 45, match: 85, content: 80, sync: hasSync ? 80 : 0, source: 70, reasons: ["lrclib-direct"] },
    matchedTrack: { title: hit.trackName || hint.title, artists: hit.artistName ? [hit.artistName] : [], durationMs: hit.durationSec > 0 ? hit.durationSec * 1000 : hint.durationMs },
  };
}

export async function fetchSyncedLyrics(hint: GeniusHint, signal?: AbortSignal): Promise<LyricsCandidate | null> {
  const q = [hint.artist, stripVersion(hint.title)].filter(Boolean).join(" ").trim();
  if (!q) return null;
  const headers = { accept: "application/json", "user-agent": UA };
  try {
    const params = new URLSearchParams({ track_name: stripVersion(hint.title), artist_name: hint.artist });
    let hits: SyncedHit[] = [];
    const exact = await fetch(API + "/get?" + params.toString(), { headers: headers, signal: signal });
    if (exact.ok) hits = parseLrcLibSearch([await exact.json()]);
    if (hits.length === 0) {
      const searchRes = await fetch(API + "/search?q=" + encodeURIComponent(q), { headers: headers, signal: signal });
      if (!searchRes.ok) return null;
      hits = parseLrcLibSearch(await searchRes.json());
    }
    const best = pickBestSyncedHit(hits, hint);
    if (!best) return null;
    return toSyncedCandidate(best, hint);
  } catch {
    return null;
  }
}
