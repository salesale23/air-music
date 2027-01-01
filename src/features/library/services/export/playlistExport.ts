import * as archive from "fflate";
import type * as sharedTypes from "@/shared/types";
import * as localMedia from "@/shared/media/local";
import * as audioFormat from "@/shared/storage/audioFormat";
import * as audioStore from "@/shared/storage/airDb";
import * as youtubeApi from "@/shared/youtube";
import * as soundcloudMedia from "@/shared/media/soundcloud";
import * as streamResolver from "@/features/player/engine/streamResolver";
import * as translations from "@/languages";
import * as logger from "@/shared/utils/logger";

type Track = sharedTypes.Track;
const { Zip, ZipPassThrough } = archive;
const { isLocalTrackId, localFileId } = localMedia;
const { isStandaloneAudioFile } = audioFormat;
const { airDb } = audioStore;
const { downloadAudioBytes, toVideoId } = youtubeApi;
const { toSoundCloudTrackId } = soundcloudMedia;
const { resolvePlaybackStream } = streamResolver;
const { createTranslatorSync, getStoredLocale } = translations;
const { log } = logger;

/* oxlint-disable no-control-regex -- control characters are escaped and stripped on purpose */
export type ExportKind = "txt" | "local" | "mp3";

type PlaylistSource = {
  tracks: Track[];
  title: string;
};
export type ExportPlaylistLike = PlaylistSource;

type ProgressInfo = {
  done: number;
  total: number;
};
export type ExportProgress = ProgressInfo;

type SkippedTrack = {
  title: string;
  artist: string;
  reason: string;
};
export type SkipEntry = SkippedTrack;

type ExportOutcome = {
  kind: ExportKind;
  path?: string;
  fileName: string;
  total: number;
  exported: number;
  skipped: SkipEntry[];
  cancelled?: boolean;
  noLocal?: boolean;
};
export type ExportResult = ExportOutcome;

type ParsedPlaylist = {
  title: string;
  tracks: Track[];
  skippedCount: number;
};
export type ParsedAirPlaylist = ParsedPlaylist;

const FILE_HEADER = "AIR_PLAYLIST_V1";
const ENVELOPE_HEADER = "AIR_PLAYLIST_ENC_V1";
const ENVELOPE_VERSION = 1;
const ENVELOPE_PASSPHRASE = "air-playlist-export::v1";
const MAX_BASE = 120;
const LINE_BREAK = "\n";
const BASE64_SLICE = 0x8000;
const BLANK = "";

// The passphrase ships with every Air build: this keeps casual readers out of
// an exported file, but it is obfuscation rather than account-grade secrecy.
class CorruptedAirFile extends Error {
  constructor() {
    super("corrupted");
    this.name = "CorruptedAirFileError";
  }
}
const CorruptedAirFileError = CorruptedAirFile;
export { CorruptedAirFileError };

class UnsupportedAirVersion extends Error {
  constructor() {
    super("unsupported-version");
    this.name = "UnsupportedAirVersionError";
  }
}
const UnsupportedAirVersionError = UnsupportedAirVersion;
export { UnsupportedAirVersionError };

function bytesToBase64(input: Uint8Array): string {
  const encodedChunks: string[] = [];
  for (let start = 0; start < input.length; start += BASE64_SLICE) {
    const piece = input.subarray(start, start + BASE64_SLICE);
    encodedChunks.push(String.fromCharCode(...piece));
  }
  return btoa(encodedChunks.join(BLANK));
}

function decodeBase64(base64Input: string): Uint8Array<ArrayBuffer> {
  const decodedBinary = atob(base64Input.replace(/\s+/g, BLANK));
  const rawBuffer = new ArrayBuffer(decodedBinary.length);
  const bytes = new Uint8Array(rawBuffer);
  for (let index = 0; index < decodedBinary.length; index += 1) {
    bytes[index] = decodedBinary.charCodeAt(index);
  }
  return bytes;
}

const makeEncoder = () => new TextEncoder();

async function exportCipherKey(): Promise<CryptoKey> {
  const passphraseBytes = makeEncoder().encode(ENVELOPE_PASSPHRASE);
  const hashBytes = await crypto.subtle.digest("SHA-256", passphraseBytes);
  return crypto.subtle.importKey(
    "raw",
    hashBytes,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

async function envelopeMaterial(version = ENVELOPE_VERSION): Promise<Uint8Array<ArrayBuffer>> {
  return makeEncoder().encode(
    ENVELOPE_HEADER + LINE_BREAK + version + LINE_BREAK,
  ) as Uint8Array<ArrayBuffer>;
}

/** Wraps a plainText playlist cipherBytes in the encrypted envelope taken by .air files. */
export async function encryptAirText(plainText: string): Promise<string> {
  const key = await exportCipherKey();
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonce,
      additionalData: await envelopeMaterial(),
    },
    key,
    makeEncoder().encode(plainText),
  );
  const sealedBytes = new Uint8Array(sealed);
  return [
    ENVELOPE_HEADER,
    String(ENVELOPE_VERSION),
    bytesToBase64(nonce),
    bytesToBase64(sealedBytes),
  ].join(LINE_BREAK) + LINE_BREAK;
}

function dropBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function envelopeLines(text: string): string[] {
  return dropBom(text)
    .split(/\r?\n/)
    .filter((line) => line.trim() !== BLANK);
}

function envelopeVersion(rows: string[]): number {
  const version = Number(rows[1]?.trim());
  if (!Number.isInteger(version) || version < 1) {
    throw new CorruptedAirFileError();
  }
  if (version > ENVELOPE_VERSION) throw new UnsupportedAirVersionError();
  return version;
}

function envelopeBytes(rows: string[]) {
  try {
    const nonce = decodeBase64(rows[2]) as Uint8Array<ArrayBuffer>;
    const sealed = decodeBase64(
      rows.slice(3).join(BLANK),
    ) as Uint8Array<ArrayBuffer>;
    return { iv: nonce, cipher: sealed };
  } catch {
    throw new CorruptedAirFileError();
  }
}

async function decryptEnvelopeText(text: string): Promise<string> {
  const rows = envelopeLines(text);
  const isEnvelope =
    rows[0]?.trim() === ENVELOPE_HEADER && rows.length >= 4;
  if (!isEnvelope) throw new CorruptedAirFileError();

  const version = envelopeVersion(rows);
  const { iv: nonce, cipher: sealed } = envelopeBytes(rows);
  if (nonce.length !== 12 || sealed.length < 16) {
    throw new CorruptedAirFileError();
  }

  try {
    const key = await exportCipherKey();
    const plainText = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: nonce,
        additionalData: await envelopeMaterial(version),
      },
      key,
      sealed,
    );
    return new TextDecoder().decode(plainText);
  } catch {
    throw new CorruptedAirFileError();
  }
}

/** Accepts both legacy plainText exports and encrypted .air envelopes. */
export async function parseAnyAirPlaylist(
  text: string,
): Promise<ParsedAirPlaylist> {
  const cleaned = dropBom(text);
  const leadLine = cleaned.split(/\r?\n/)[0]?.trim() ?? BLANK;
  if (leadLine !== ENVELOPE_HEADER) return parseAirPlaylist(cleaned);
  return parseAirPlaylist(await decryptEnvelopeText(cleaned));
}

const ORIGIN_LOCAL = "local";
const ORIGIN_SOUNDCLOUD = "soundcloud";
const ORIGIN_SPOTIFY = "spotify";
const ORIGIN_YOUTUBE = "youtube";

export function deriveSource(item: Track): string {
  const id = item.id ?? BLANK;
  if (isLocalTrackId(id)) return ORIGIN_LOCAL;
  if (toSoundCloudTrackId(id)) return ORIGIN_SOUNDCLOUD;
  if (id.startsWith("spotify:") || item.spotifyId) return ORIGIN_SPOTIFY;

  const tags = (item.sources ?? []).map((tag) =>
    tag.toLowerCase(),
  );
  const anyTag = (match: (label: string) => boolean) =>
    tags.some(match);
  if (anyTag((label) => label.includes(ORIGIN_SOUNDCLOUD))) {
    return ORIGIN_SOUNDCLOUD;
  }
  if (anyTag((label) => label.includes(ORIGIN_SPOTIFY))) {
    return ORIGIN_SPOTIFY;
  }
  if (anyTag((label) => label.includes(ORIGIN_YOUTUBE) || label === "yt")) {
    return ORIGIN_YOUTUBE;
  }
  if (toVideoId(id) || id.startsWith("yt:")) return ORIGIN_YOUTUBE;
  return "unknown";
}

export function parseTrackIdForSource(origin: string, item: Track): string {
  const id = item.id ?? BLANK;
  const lowerSource = origin.toLowerCase();
  if (lowerSource === ORIGIN_SOUNDCLOUD) {
    return toSoundCloudTrackId(id) ?? id.replace(/^sc:/, BLANK);
  }
  if (lowerSource === ORIGIN_YOUTUBE) {
    return toVideoId(id) ?? id.replace(/^yt:/, BLANK);
  }
  return id;
}

export function buildRawTrackId(source: string, rawIdentifier: string): string {
  const lowerSource = source.toLowerCase().trim();
  const id = (rawIdentifier ?? BLANK).trim();
  if (!id) return id;
  if (lowerSource === ORIGIN_SOUNDCLOUD) {
    return id.startsWith("sc:") ? id : "sc:" + id;
  }
  if (lowerSource === ORIGIN_YOUTUBE) return id;
  if (lowerSource === ORIGIN_SPOTIFY) {
    return id.startsWith("spotify:") ? id : "spotify:" + id;
  }
  return id;
}

const ESCAPE_TABLE: Array<[RegExp, string]> = [
  [/\\/g, "\\\\"],
  [/\t/g, "\\t"],
  [/\r/g, "\\r"],
  [/\n/g, "\\n"],
];

const UNESCAPE_TABLE: Array<[RegExp, string]> = [
  [/\\\\/g, "\u0000"],
  [/\\t/g, "\t"],
  [/\\r/g, "\r"],
  [/\\n/g, "\n"],
  [/\u0000/g, "\\"],
];

function mapEscapes(value: string, table: Array<[RegExp, string]>) {
  let outcome = value;
  for (const [pattern, replacement] of table) {
    outcome = outcome.replace(pattern, replacement);
  }
  return outcome;
}

const escField = (value: string) => mapEscapes(value, ESCAPE_TABLE);
const unescField = (value: string) => mapEscapes(value, UNESCAPE_TABLE);

function encodeTrack(track: Track): string {
  const origin = deriveSource(track);
  const rawIdentifier = parseTrackIdForSource(origin, track);
  const artist = track.artists ?? BLANK;
  const row = [
    "track",
    origin,
    escField(rawIdentifier),
    escField(track.title ?? BLANK),
    escField(artist),
  ];
  return row.join("\t");
}

export function serializeAirPlaylist(playlistTitle: string, items: Track[]): string {
  const titleLine =
    "title\t" + escField((playlistTitle ?? BLANK).trim() || "Playlist");
  const rows = [FILE_HEADER, titleLine, ...items.map(encodeTrack)];
  return rows.join(LINE_BREAK) + LINE_BREAK;
}

function trackFromRow(fields: string[]): Track | null {
  const source = fields[1].trim();
  const rawIdentifier = unescField(fields[2]);
  const title = unescField(fields[3]);
  const artist = unescField(fields[4]);
  if (!rawIdentifier || !title) return null;
  return {
    id: buildRawTrackId(source, rawIdentifier),
    title,
    artists: artist,
    artistList: artist ? [{ id: BLANK, name: artist }] : undefined,
    coverUrl: BLANK,
    durationMs: 0,
    playCount: 0,
  };
}

function looksLikeTrack(parts: string[]): boolean {
  return parts[0] === "track" && parts.length >= 5;
}

export function parseAirPlaylist(raw: string): ParsedAirPlaylist {
  const rows = dropBom(raw).split(/\r?\n/);
  let playlistTitle = "Imported playlist";
  let skippedCount = 0;
  let foundHeader = false;
  const tracks: Track[] = [];

  for (const line of rows) {
    if (!foundHeader) {
      if (line.trim() === FILE_HEADER) foundHeader = true;
      continue;
    }
    if (!line) continue;

    const parts = line.split("\t");
    const isTitleRow = parts[0] === "title" && parts.length >= 2;
    if (isTitleRow) {
      const parsedTitle = unescField(parts.slice(1).join("\t"));
      if (parsedTitle) playlistTitle = parsedTitle;
      continue;
    }

    const parsedTrack = looksLikeTrack(parts) ? trackFromRow(parts) : null;
    if (parsedTrack) tracks.push(parsedTrack);
    else skippedCount += 1;
  }

  if (!foundHeader) throw new Error("not an Air playlist file");
  return { title: playlistTitle, tracks, skippedCount };
}

export function sanitizeFileSegment(rawValue: string): string {
  let s = (rawValue ?? BLANK).normalize("NFC");
  s = s.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/[. ]+$/g, "").trim();
  if (!s) s = "Unknown";
  if (s.length > MAX_BASE) s = s.slice(0, MAX_BASE).trim();
  return s || "Unknown";
}

export function numberedFileName(index: number, total: number, title: string, artist: string, ext: string): string {
  const width = String(Math.max(total, 1)).length;
  const num = String(index).padStart(Math.max(width, 2), "0");
  const cleanExt = (ext || "mp3").replace(/^\./, "").toLowerCase();
  return num + " - " + sanitizeFileSegment(title) + " - " + sanitizeFileSegment(artist) + "." + cleanExt;
}

export function dedupeName(name: string, used: Set<string>): string {
  const lower = name.toLowerCase();
  if (!used.has(lower)) { used.add(lower); return name; }
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let i = 2;
  let candidate = base + " (" + i + ")" + ext;
  while (used.has(candidate.toLowerCase())) { i += 1; candidate = base + " (" + i + ")" + ext; }
  used.add(candidate.toLowerCase());
  return candidate;
}

function extForMime(mimeType: string): string {
  const m = (mimeType || "").split(";")[0].trim().toLowerCase();
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("flac")) return "flac";
  if (m.includes("wav")) return "wav";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("opus")) return "ogg";
  if (m.includes("mp4") || m.includes("aac") || m.includes("m4a")) return "m4a";
  if (m.includes("webm")) return "webm";
  return "mp3";
}

async function fetchOnlineBytes(track: Track, signal: AbortSignal): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const cached = await airDb.getAudio(track.id).catch(() => null);
  if (cached?.blob && cached.blob.size > 0) {
    const bytes = new Uint8Array(await cached.blob.arrayBuffer());
    if (isStandaloneAudioFile(bytes.subarray(0, 16))) {
      return { bytes, mimeType: cached.blob.type || cached.mimeType || "audio/webm" };
    }
  }
  const stream = await resolvePlaybackStream(track, signal);
  try {
    let bytes: Uint8Array | null;
    let mimeType = stream.mimeType || "";
    if (stream.blob) { bytes = new Uint8Array(await stream.blob.arrayBuffer()); mimeType = mimeType || stream.blob.type; }
    else if (stream.completed) { const blob = await stream.completed; bytes = new Uint8Array(await blob.arrayBuffer()); mimeType = mimeType || blob.type; }
    else bytes = await downloadAudioBytes(stream.url, { contentLength: stream.contentLength, signal });
    if (!bytes || bytes.byteLength === 0) throw new Error("empty download");
    if (!isStandaloneAudioFile(bytes.subarray(0, 16))) throw new Error("not standalone audio");
    return { bytes, mimeType };
  } finally { stream.release?.(); }
}

interface Bridge {
  playlistExportSaveTxt?: (fileName: string, content: string) => Promise<string | null>;
  playlistExportSaveZip?: (fileName: string) => Promise<string | null>;
  playlistExportWriteChunk?: (filePath: string, chunkBase64: string) => Promise<boolean>;
  playlistExportLocalFiles?: (input: { destDir: string; files: { sourceId: string; destName: string }[] }) => Promise<{ copied: number; failed: string[] }>;
  playlistExportRemoveFile?: (filePath: string) => Promise<boolean>;
  playlistExportPickFolder?: () => Promise<string | null>;
  playlistExportPickTxt?: () => Promise<string | null>;
}

function getBridge(): Bridge | undefined {
  return (typeof window !== "undefined" ? (window as unknown as { airElectron?: Bridge }).airElectron : undefined);
}

export async function exportPlaylist(
  input: ExportPlaylistLike,
  kind: ExportKind,
  opts: { signal?: AbortSignal; onProgress?: (p: ExportProgress) => void } = {},
): Promise<ExportResult> {
  const signal = opts.signal ?? new AbortController().signal;
  const bridge = getBridge();
  const tracks = input.tracks ?? [];
  const tr = createTranslatorSync(getStoredLocale());
  const baseName = sanitizeFileSegment(input.title || "Playlist");
  const skipped: SkipEntry[] = [];
  const report = (done: number) => opts.onProgress?.({ done, total: tracks.length });
  const skipTrack = (title: string, artist: string) =>
    skipped.push({ title, artist, reason: tr("export.failed_reason") });

  if (kind === "txt") {
    const content = await encryptAirText(serializeAirPlaylist(input.title, tracks));
    const fileName = baseName + ".air";
    let savedPath: string | undefined;
    if (bridge?.playlistExportSaveTxt) {
      const p = await bridge.playlistExportSaveTxt(fileName, content);
      if (!p) return { kind, fileName, total: tracks.length, exported: 0, skipped, cancelled: true };
      savedPath = p;
    } else {
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = fileName; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    report(tracks.length);
    return { kind, fileName, path: savedPath, total: tracks.length, exported: tracks.length, skipped };
  }

  if (kind === "local") {
    const locals = tracks.filter((t) => isLocalTrackId(t.id));
    if (locals.length === 0) {
      return { kind, fileName: baseName, total: tracks.length, exported: 0, skipped, noLocal: true };
    }
    if (!bridge?.playlistExportLocalFiles || !bridge?.playlistExportPickFolder) throw new Error(tr("export.failed"));
    const destDir = await bridge.playlistExportPickFolder();
    if (!destDir) return { kind, fileName: baseName, total: tracks.length, exported: 0, skipped, cancelled: true };
    const used = new Set<string>();
    const files = locals.map((track) => {
      const idx = tracks.indexOf(track) + 1;
      return { sourceId: localFileId(track.id), destName: dedupeName(numberedFileName(idx, tracks.length, track.title, track.artists ?? "", "mp3"), used), track };
    });
    const result = await bridge.playlistExportLocalFiles({ destDir, files: files.map((f) => ({ sourceId: f.sourceId, destName: f.destName })) });
    for (const name of result.failed) {
      const f = files.find((x) => x.destName === name);
      skipTrack(f?.track.title ?? name, f?.track.artists ?? "");
    }
    report(tracks.length);
    return { kind, fileName: baseName, path: destDir, total: tracks.length, exported: result.copied, skipped };
  }

  const fileName = baseName + ".zip";
  if (!bridge?.playlistExportSaveZip || !bridge?.playlistExportWriteChunk) throw new Error(tr("export.zip_failed"));
  const destPath = await bridge.playlistExportSaveZip(fileName);
  if (!destPath) return { kind, fileName, total: tracks.length, exported: 0, skipped, cancelled: true };

  let pending: Promise<boolean> = Promise.resolve(true);
  let writeFailed = false;
  let bytesWritten = 0;
  // fflate's Zip callback is (error, chunk, final) — the chunk is the SECOND
  // argument. Reading the first arg as the chunk silently drops every byte.
  const zip = new Zip((_err, chunk) => {
    if (!(chunk instanceof Uint8Array) || chunk.length === 0) return;
    bytesWritten += chunk.length;
    const b64 = bytesToBase64(chunk);
    pending = pending.then(async () => {
      const ok = await bridge.playlistExportWriteChunk!(destPath, b64);
      if (!ok) writeFailed = true;
      return ok;
    });
  });
  const used = new Set<string>();
  let exported = 0;
  for (let i = 0; i < tracks.length; i += 1) {
    if (signal.aborted) break;
    const track = tracks[i];
    try {
      let bytes: Uint8Array;
      let ext: string;
      if (isLocalTrackId(track.id)) {
        const res = await fetch("air-local://audio/" + localFileId(track.id), { signal });
        if (!res.ok) throw new Error("local file missing");
        bytes = new Uint8Array(await res.arrayBuffer());
        if (!isStandaloneAudioFile(bytes.subarray(0, 16))) throw new Error("broken local file");
        ext = "mp3";
      } else {
        const got = await fetchOnlineBytes(track, signal);
        bytes = got.bytes;
        ext = extForMime(got.mimeType);
      }
      const name = dedupeName(numberedFileName(i + 1, tracks.length, track.title, track.artists ?? "", ext), used);
      const entry = new ZipPassThrough(name);
      zip.add(entry);
      entry.push(bytes, true);
      exported += 1;
    } catch (err) {
      log("yellow", "export", "skipped " + track.title + ": " + String(err));
      skipTrack(track.title, track.artists ?? "");
    }
    report(i + 1);
  }
  zip.end();
  await pending;
  if (writeFailed || exported === 0 || bytesWritten === 0) {
    try { await bridge.playlistExportRemoveFile?.(destPath); } catch { /* best effort */ }
    throw new Error(tr("export.zip_failed"));
  }
  return { kind, fileName, path: destPath, total: tracks.length, exported, skipped };
}

export async function pickAndParseAirPlaylist(): Promise<{ parsed: ParsedAirPlaylist; text: string } | null> {
  const bridge = getBridge();
  if (bridge?.playlistExportPickTxt) {
    const text = await bridge.playlistExportPickTxt();
    if (text === null) return null;
    return { parsed: await parseAnyAirPlaylist(text), text };
  }
  return null;
}

