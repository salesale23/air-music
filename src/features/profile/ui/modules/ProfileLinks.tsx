import {
  createContext as makeContext,
  useCallback as useCb,
  useContext as useCtx,
  useState as useS,
  type HTMLAttributes as HtmlAttrs,
  type KeyboardEvent as KeyEvent,
  type MouseEvent as PointerEvent,
  type ReactNode as Node,
} from "react";
import ArtistLink from "@/features/artist/ui/ArtistLink";
import { prefetchCollection as warmCollection } from "@/features/collection/hooks/useCollection";
import { openRelease as launchRelease } from "@/features/collection/lib/openRelease";
import {
  collectionPath as buildCollectionPath,
  collectionPreviewState as previewStateFor,
} from "@/features/collection/lib/collectionPreview";
import {
  playerEngine as engine,
  useSongMenuItems as useTrackMenu,
} from "@/features/player";
import { useStableNavigate as useNavigateSafely } from "@/shared/hooks/useStableNavigate";
import { cn as cx } from "@/shared/lib";
import { CardMenu as TrackContextMenu } from "./CardMenu";
import type {
  ProfileAlbum as Album,
  ProfileArtist as Artist,
  ProfilePlaylist as Playlist,
  ProfileTrack as Track,
} from "../../model/types";

export const PRESSABLE_ROW =
  "cursor-pointer transition-colors duration-150 hover:bg-fill";

export const TRACK_ROW_CLASS =
  "-mx-1.5 flex min-w-0 items-center gap-2.5 rounded-control p-1.5";

/** keys that activate a pressable element, matching what a native button accepts */
const ACTIVATOR_KEYS = new Set(["Enter", " "]);

/** supplied by the modal that hosts the profile: shut it first when a link leaves the page */
const LeaveProfileContext = makeContext<(() => void) | undefined>(undefined);

export function LeaveProfileProvider({
  onLeave,
  children,
}: {
  onLeave?: () => void;
  children: Node;
}) {
  return (
    <LeaveProfileContext.Provider value={onLeave}>
      {children}
    </LeaveProfileContext.Provider>
  );
}

type PressHandlers = Pick<
  HtmlAttrs<HTMLElement>,
  "onKeyDown" | "role" | "tabIndex" | "onClick"
>;

/** handlers that make a plain element respond to click, Enter or Space */
function pressHandlers(onPress: () => void): PressHandlers {
  const handleKey = (event: KeyEvent<HTMLElement>) => {
    if (!ACTIVATOR_KEYS.has(event.key)) return;
    event.preventDefault();
    onPress();
  };
  return {
    role: "button",
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: handleKey,
  };
}

export function playTrackProps(
  track: Track,
  queue?: Track[],
): PressHandlers | null {
  const { playable } = track;
  if (!playable) return null;
  return pressHandlers(() => {
    const queueItems = queue ?? [track];
    const playables = queueItems.flatMap((item) => item.playable ?? []);
    void engine.playTrack(playable, playables, null);
  });
}

/** fields the song menu reads from a profile track, falling back to what the server stored */
function menuSubjectFor(track: Track) {
  const stored = track.playable;
  return {
    searchType: "track" as const,
    coverUrl: stored?.coverUrl ?? track.coverUrl ?? "",
    durationMs: stored?.durationMs,
    artistList: stored?.artistList,
    artistId: stored?.artistId,
    artists: stored?.artists ?? track.artist,
    title: stored?.title ?? track.title,
    id: stored?.id,
  };
}

export function useTrackContextMenu(track: Track) {
  const { playable } = track;
  const items = useTrackMenu(menuSubjectFor(track));
  const [spot, setSpot] = useS<{ x: number; y: number } | null>(null);

  const onContextMenu = useCb(
    (event: PointerEvent) => {
      if (!playable || items.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      setSpot({ x: event.clientX, y: event.clientY });
    },
    [playable, items.length],
  );
  const close = useCb(() => setSpot(null), []);

  let menu: Node = null;
  if (playable) {
    menu = (
      <span className="hidden" aria-hidden>
        <TrackContextMenu items={items} position={spot} onClose={close} />
      </span>
    );
  }
  return { open: spot !== null, onContextMenu, menu };
}

function artistHref(artistId: string): string {
  return `/artist?id=${encodeURIComponent(artistId)}`;
}

export function useOpenArtistProps(artist: Artist): PressHandlers | null {
  const navigate = useNavigateSafely();
  const onLeave = useCtx(LeaveProfileContext);
  const target = artist.id;
  if (!target) return null;
  return pressHandlers(() => {
    onLeave?.();
    navigate(artistHref(target));
  });
}

export function useOpenAlbumProps(
  album: Album,
): (PressHandlers & { onPointerDown?: () => void }) | null {
  const navigate = useNavigateSafely();
  const onLeave = useCtx(LeaveProfileContext);
  const target = album.id;
  if (!target) return null;

  const open = () => {
    void launchRelease(target, () => {
      onLeave?.();
      navigate(buildCollectionPath("album", target), {
        state: previewStateFor({
          title: album.title,
          subtitle: album.artist,
          coverUrl: album.coverUrl,
        }),
      });
    });
  };
  return {
    ...pressHandlers(open),
    onPointerDown: () => warmCollection("album", target),
  };
}

export function useOpenPlaylist(playlist: Playlist): (() => void) | null {
  const navigate = useNavigateSafely();
  const onLeave = useCtx(LeaveProfileContext);
  const target = playlist.id;
  if (!target) return null;

  return () => {
    onLeave?.();
    navigate(`/library/playlist?id=${encodeURIComponent(target)}`);
  };
}

export function TrackArtistsLink({
  track,
  className,
}: {
  track: Track;
  className?: string;
}) {
  const onLeave = useCtx(LeaveProfileContext);
  const { playable } = track;
  const artists = playable?.artistList;
  if (!artists?.length) {
    return <span className={cx("truncate", className)}>{track.artist}</span>;
  }
  return (
    <ArtistLink
      artistList={artists}
      onNavigate={onLeave}
      className={className}
    />
  );
}
