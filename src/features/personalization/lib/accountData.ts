import { getAuthSession } from "@/shared/api";

/** Short classification result for one track. */
export type AiReason =
  | "artist"
  | "source-tag"
  | "title"
  | "channel"
  | "description"
  | "mixed"
  | "old-release"
  | "clean";

export interface AiCheckResult {
  ai: boolean;
  reason: AiReason;
  at: number;
  /** Channel/account ID of the uploader (YouTube channel ID, SoundCloud `sc_user_<n>`). */
  uploaderId?: string;
  /** Display name of that uploader at check time. */
  uploaderName?: string;
}

export interface NotInterestedEntry {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  /** Genre and a few tags of the marked song, used to show less similar music. */
  genre?: string;
  tags?: string[];
  at: number;
}

/** "human" = the listener said the detection was wrong; "ai" = the listener marked the song as AI. */
export type AiOverride = "human" | "ai";

/**
 * An uploader the listener blocked as AI: every song uploaded by that channel/account is
 * treated as AI, whatever artist is credited on it.
 */
export interface AiUploaderEntry {
  id: string;
  name: string;
  at: number;
}

/** The per-account file kept under %APPDATA%\\Air\\features (Linux: ~/.config/Air/features). */
export interface AccountDataFile {
  version: 1;
  aiDetection: boolean;
  aiResults: Record<string, AiCheckResult>;
  aiOverrides: Record<string, AiOverride>;
  aiUploaders: AiUploaderEntry[];
  notInterested: NotInterestedEntry[];
}

type AccountDataBridge = NonNullable<Window["airElectron"]>["accountData"];

const memoryFallback = new Map<string, AccountDataFile>();

function bridge(): AccountDataBridge {
  return typeof window !== "undefined" ? window.airElectron?.accountData : undefined;
}

export function createEmptyAccountData(): AccountDataFile {
  return {
    version: 1,
    aiDetection: true,
    aiResults: {},
    aiOverrides: {},
    aiUploaders: [],
    notInterested: [],
  };
}

/** Signed-in accounts use their user id; signed-out use one shared "local" bucket. */
export function accountDataKey(): string {
  try {
    const id = getAuthSession()?.user?.id;
    if (typeof id === "string" && id.trim()) {
      return id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || "local";
    }
  } catch {
    // fall through to the local bucket
  }
  return "local";
}

function asReason(value: unknown): AiReason {
  const reasons: AiReason[] = [
    "artist",
    "source-tag",
    "title",
    "channel",
    "description",
    "mixed",
    "old-release",
    "clean",
  ];
  return reasons.includes(value as AiReason) ? (value as AiReason) : "clean";
}

/** Defensive copy of whatever came back from disk: only known fields, bounded types. */
export function normalizeAccountData(raw: unknown): AccountDataFile {
  const empty = createEmptyAccountData();
  if (!raw || typeof raw !== "object") return empty;
  const record = raw as Record<string, unknown>;
  const out: AccountDataFile = {
    version: 1,
    aiDetection: typeof record.aiDetection === "boolean" ? record.aiDetection : true,
    aiResults: {},
    aiOverrides: {},
    aiUploaders: [],
    notInterested: [],
  };
  if (record.aiResults && typeof record.aiResults === "object") {
    for (const [id, value] of Object.entries(record.aiResults as Record<string, unknown>)) {
      if (!id || id.length > 80 || !value || typeof value !== "object") continue;
      const item = value as Record<string, unknown>;
      if (typeof item.ai !== "boolean") continue;
      const result: AiCheckResult = {
        ai: item.ai,
        reason: asReason(item.reason),
        at: typeof item.at === "number" ? item.at : 0,
      };
      const uploaderId = typeof item.uploaderId === "string" ? item.uploaderId.trim().slice(0, 80) : "";
      if (uploaderId) {
        result.uploaderId = uploaderId;
        const uploaderName =
          typeof item.uploaderName === "string" ? item.uploaderName.trim().slice(0, 160) : "";
        if (uploaderName) result.uploaderName = uploaderName;
      }
      out.aiResults[id] = result;
    }
  }
  if (record.aiOverrides && typeof record.aiOverrides === "object") {
    for (const [id, value] of Object.entries(record.aiOverrides as Record<string, unknown>)) {
      if ((value === "human" || value === "ai") && id && id.length <= 80) out.aiOverrides[id] = value;
    }
  }
  if (Array.isArray(record.aiUploaders)) {
    const seen = new Set<string>();
    for (const rawEntry of record.aiUploaders) {
      if (out.aiUploaders.length >= 2000) break;
      if (!rawEntry || typeof rawEntry !== "object") continue;
      const entry = rawEntry as Record<string, unknown>;
      if (typeof entry.id !== "string") continue;
      const id = entry.id.trim().slice(0, 80);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const name = typeof entry.name === "string" ? entry.name.trim().slice(0, 160) : "";
      out.aiUploaders.push({ id, name, at: typeof entry.at === "number" ? entry.at : 0 });
    }
  }
  if (Array.isArray(record.notInterested)) {
    for (const rawEntry of record.notInterested) {
      if (!rawEntry || typeof rawEntry !== "object") continue;
      const entry = rawEntry as Record<string, unknown>;
      if (typeof entry.id !== "string" || !entry.id) continue;
      if (out.notInterested.some((existing) => existing.id === entry.id)) continue;
      const item: NotInterestedEntry = {
        id: entry.id.slice(0, 80),
        title: typeof entry.title === "string" ? entry.title.slice(0, 240) : "",
        artist: typeof entry.artist === "string" ? entry.artist.slice(0, 160) : "",
        at: typeof entry.at === "number" ? entry.at : 0,
      };
      if (typeof entry.artistId === "string" && entry.artistId) item.artistId = entry.artistId.slice(0, 80);
      if (typeof entry.genre === "string" && entry.genre) item.genre = entry.genre.slice(0, 60);
      if (Array.isArray(entry.tags)) {
        const tags = entry.tags
          .filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0)
          .map((tag) => tag.slice(0, 40))
          .slice(0, 8);
        if (tags.length > 0) item.tags = tags;
      }
      out.notInterested.push(item);
    }
  }
  return out;
}

export async function readAccountData(accountKey: string): Promise<AccountDataFile> {
  const api = bridge();
  if (!api) {
    const cached = memoryFallback.get(accountKey);
    return cached ? normalizeAccountData(cached) : createEmptyAccountData();
  }
  try {
    const raw = await api.get(accountKey);
    return normalizeAccountData(raw);
  } catch {
    return createEmptyAccountData();
  }
}

export async function writeAccountData(accountKey: string, data: AccountDataFile): Promise<void> {
  const clean = normalizeAccountData(data);
  const api = bridge();
  if (!api) {
    memoryFallback.set(accountKey, clean);
    return;
  }
  try {
    await api.set(accountKey, clean);
  } catch {
    // A failed save must never break playback; the next change tries again.
  }
}
