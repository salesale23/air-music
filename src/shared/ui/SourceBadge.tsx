import { isSoundCloudCatalogId } from "@/shared/media/soundcloud";
import { createTranslatorSync, getStoredLocale } from "@/languages";

export interface SourceBadgeProps {
  trackId?: string;
  sources?: string[];
  className?: string;
}

// Badge codes, track-id prefixes and the pattern for a bare YouTube video id.
const YOUTUBE_CODE = "YT";
const SOUNDCLOUD_CODE = "SC";
const SPOTIFY_CODE = "SP";
const SPOTIFY_PREFIX = "spotify:";
const LOCAL_PREFIX = "air-local:";
const YOUTUBE_PREFIX = /^yt:/;
const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const BADGE_ROLE = "img";
const BADGE_CLASS =
  "inline-flex shrink-0 items-center justify-center rounded-[3px] bg-white/10 px-[4px] py-[1px] font-mono text-[9px] font-[600] tracking-wide text-text-secondary ";

const TITLE_KEYS: Record<string, string> = {
  YT: "sources.youtube_music",
  SC: "sources.soundcloud",
  SP: "sources.spotify",
};

export function sourceBadgeFor(
  trackId?: string,
  sources?: string[],
): string | null {
  if (sources && sources.length > 0) return sources[0] ?? null;
  if (!trackId) return null;
  if (trackId.startsWith(SPOTIFY_PREFIX)) return SPOTIFY_CODE;
  if (isSoundCloudCatalogId(trackId)) return SOUNDCLOUD_CODE;
  if (trackId.startsWith(LOCAL_PREFIX)) return YOUTUBE_CODE;
  if (YOUTUBE_ID_PATTERN.test(trackId.replace(YOUTUBE_PREFIX, ""))) {
    return YOUTUBE_CODE;
  }
  return null;
}

export function SourceBadge({
  trackId,
  sources,
  className = "",
}: SourceBadgeProps) {
  const code = sourceBadgeFor(trackId, sources);
  if (!code) return null;
  const titleKey = TITLE_KEYS[code];
  const label = titleKey
    ? createTranslatorSync(getStoredLocale())(titleKey)
    : code;
  return (
    <span
      role={BADGE_ROLE}
      aria-label={label}
      title={label}
      className={BADGE_CLASS + className}
    >
      {code}
    </span>
  );
}

export default SourceBadge;
