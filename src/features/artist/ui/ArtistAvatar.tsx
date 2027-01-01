import { useState, type CSSProperties } from "react";
import { cn } from "@/shared/lib/utils";
import type { TrackArtist } from "@/shared/types";
import { useArtistAvatar } from "../hooks/useArtistAvatar";
import {
  AVATAR_PIXELS,
  avatarArtistIds,
  sizedAvatarUrl,
} from "../lib/artistAvatar";

/** how much of the trailing circle hides behind the leading one, and the hairline gap left between them */
const STACK_OVERLAP = 0.35;
const STACK_GAP_PX = 1.5;

export interface ArtistAvatarProps {
  artistId?: string;
  artistList?: TrackArtist[];
  size: number;
  className?: string;
}

/** the avatar at the shared pixel size; a missing picture (null) or a pending lookup (undefined) stays as it is */
function useAvatarUrl(artistId?: string): string | null | undefined {
  const avatar = useArtistAvatar(artistId);
  if (!avatar) return avatar;
  return sizedAvatarUrl(avatar, AVATAR_PIXELS);
}

/**
 * Cuts a round notch out of a circle: the hole is centred where the leading avatar covers the
 * trailing one, a touch wider than that avatar so a thin gap remains visible.
 */
function cutoutMask(size: number): CSSProperties {
  const middle = size / 2;
  const notchX = middle - size * (1 - STACK_OVERLAP);
  const notchRadius = middle + STACK_GAP_PX;
  const gradient = `radial-gradient(circle at ${notchX}px 50%, transparent ${notchRadius - 0.5}px, #000 ${notchRadius}px)`;
  return { maskImage: gradient, WebkitMaskImage: gradient };
}

interface AvatarCircleProps {
  url: string | undefined;
  size: number;
  style?: CSSProperties;
  onError: () => void;
}

function AvatarCircle({ url, size, style, onError }: AvatarCircleProps) {
  const [shownUrl, setShownUrl] = useState<string | null>(null);
  const visible = url !== undefined && url === shownUrl;

  return (
    <span
      className="relative inline-block shrink-0 overflow-hidden rounded-full"
      style={{ width: size, height: size, ...style }}
    >
      <span
        className={cn(
          "absolute inset-0 rounded-full bg-current/20 transition-opacity duration-300",
          // the pulse belongs to a picture that is still on its way: keeping it running
          // below a loaded avatar (this sits in the player bar on every page) would hold
          // the compositor busy for good, and its keyframes win over opacity-0
          visible ? "opacity-0" : url && "animate-pulse",
        )}
      />
      {url ? (
        <img
          key={url}
          src={url}
          alt=""
          draggable={false}
          decoding="async"
          onLoad={() => setShownUrl(url)}
          onError={onError}
          className={cn(
            "absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 ease-out",
            visible && "opacity-100",
          )}
        />
      ) : null}
    </span>
  );
}

export default function ArtistAvatar({
  artistId,
  artistList,
  size,
  className,
}: ArtistAvatarProps) {
  const [leadId, secondId] = avatarArtistIds(artistId, artistList);
  const leadUrl = useAvatarUrl(leadId);
  const secondUrl = useAvatarUrl(secondId);
  const [brokenUrls, setBrokenUrls] = useState<ReadonlySet<string>>(
    () => new Set(),
  );

  const watchForError = (url: string | null | undefined) => () => {
    if (!url) return;
    setBrokenUrls((previous) => new Set(previous).add(url));
  };

  const circles = [leadUrl, secondUrl].filter(
    (url): url is string | undefined =>
      url !== null && !(url && brokenUrls.has(url)),
  );
  if (!leadId || circles.length === 0) return null;

  return (
    <span aria-hidden className={cn("inline-flex shrink-0", className)}>
      {circles.map((url, slot) =>
        slot === 0 ? (
          // the leading avatar always sits on top of the trailing one
          <AvatarCircle
            key={slot}
            url={url}
            size={size}
            style={{ zIndex: 1 }}
            onError={watchForError(url)}
          />
        ) : (
          <AvatarCircle
            key={slot}
            url={url}
            size={size}
            style={{
              marginLeft: -size * STACK_OVERLAP,
              ...cutoutMask(size),
            }}
            onError={watchForError(url)}
          />
        ),
      )}
    </span>
  );
}
