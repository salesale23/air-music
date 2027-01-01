import type { Track } from "@/shared/types";

/** Extracts a display name from the many shapes artist data arrives in. */
function displayNameOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value.map(displayNameOf).filter(Boolean).join(", ");
  }
  if (value && typeof value === "object") {
    const name = (value as { name?: unknown }).name;
    return typeof name === "string" ? name.trim() : "";
  }
  return "";
}

function cleanNameLine(line: string, fallback: unknown): string {
  if (line.includes("[object")) return displayNameOf(fallback);
  const cleaned = line
    .replace(/\[object Object\]/g, "")
    .replace(/^,\s*/, "")
    .replace(/\s,\s*$/, "")
    .trim();
  return cleaned || displayNameOf(fallback);
}

/** The artist line of a track: its artists text, else the names of its artist list. */
export function trackArtistNames(track: Pick<Track, "artists" | "artistList"> | null | undefined): string {
  const direct = displayNameOf(track?.artists as unknown);
  if (direct) return cleanNameLine(direct, track?.artistList);
  return displayNameOf(track?.artistList);
}