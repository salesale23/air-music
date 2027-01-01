import {
  Fragment,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useStableNavigate } from "@/shared/hooks/useStableNavigate";
import type { TrackArtist } from "@/shared/types";
import { formatArtists } from "@/shared/api/track";
import {
  cachedArtistIdByName,
  isArtistId,
  resolveArtistIdByName,
} from "../lib/artistResolver";

const SEPARATOR_CLASS = "select-none whitespace-pre";
const NAME_BUTTON_CLASS =
  "cursor-pointer hover:text-text-primary transition-colors duration-150 prevent-seek";
const INNER_CLASS =
  "inline-flex items-center whitespace-nowrap flex-nowrap shrink-0";

const MASK_EDGE =
  "linear-gradient(to right, black 0px, black calc(100% - 14px), transparent 100%)";
const MASK_EDGE_FADE =
  "linear-gradient(to right, transparent 0px, black 12px, black calc(100% - 14px), transparent 100%)";
const MASK_TRANSITION = "mask-image 200ms ease, -webkit-mask-image 200ms ease";

const INNER_STYLE_CLASS = "transform 300ms ease";

function ArtistSeparator({ label }: { label: string }) {
  return <span className={SEPARATOR_CLASS}>{label}</span>;
}

interface ArtistNameProps {
  name: unknown;
  artistId?: string;
  onNavigate?: () => void;
}

function ArtistName({ name, artistId, onNavigate }: ArtistNameProps) {
  const label = formatArtists(name as never);
  const navigate = useStableNavigate();
  const [deadEnd, setDeadEnd] = useState(
    () => !artistId && cachedArtistIdByName(label) === null,
  );

  const go = useCallback(async () => {
    const resolved = artistId || (await resolveArtistIdByName(label));
    if (!resolved) {
      setDeadEnd(true);
      return;
    }
    onNavigate?.();
    navigate(`/artist?id=${encodeURIComponent(resolved)}`);
  }, [artistId, label, navigate, onNavigate]);

  const warmUp = useCallback(() => {
    if (!artistId) void resolveArtistIdByName(label);
  }, [artistId, label]);

  if (!label.trim() || deadEnd) return <span>{label}</span>;

  const handlePointerDown = (event: PointerEvent<HTMLSpanElement>) => {
    event.stopPropagation();
  };

  const handleClick = (event: MouseEvent<HTMLSpanElement>) => {
    event.stopPropagation();
    void go();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    const activates = event.key === "Enter" || event.key === " ";
    if (!activates) return;
    event.preventDefault();
    event.stopPropagation();
    void go();
  };

  return (
    <span
      role="button"
      tabIndex={0}
      className={NAME_BUTTON_CLASS}
      onMouseEnter={warmUp}
      onFocus={warmUp}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      {label}
    </span>
  );
}

export interface ArtistLinkProps {
  name?: unknown;
  artistId?: string;
  artists?: unknown;
  artistList?: TrackArtist[];
  className?: string;
  separator?: string;
  onNavigate?: () => void;
  plain?: boolean;
}

interface LinkInput {
  name?: unknown;
  artistId?: string;
  artists?: unknown;
  artistList?: TrackArtist[];
  separator: string;
  onNavigate?: () => void;
  plain: boolean;
}

/** the plain text a link would show, from whichever source carries it */
function linkText(name: unknown, artists: unknown): string {
  return formatArtists(name as never) || formatArtists(artists as never);
}

function plainContent(input: LinkInput): ReactNode {
  const text =
    linkText(input.name, input.artists) ||
    input.artistList
      ?.map((artist) => formatArtists(artist as never))
      .join(input.separator);
  if (!text) return null;
  return <span>{text}</span>;
}

function listedArtistId(
  artist: TrackArtist,
  input: LinkInput,
  singleArtist: boolean,
): string | undefined {
  if (isArtistId(artist.id)) return artist.id;
  if (singleArtist && isArtistId(input.artistId)) return input.artistId;
  return undefined;
}

function listedContent(input: LinkInput, list: TrackArtist[]): ReactNode {
  const singleArtist = list.length === 1;
  return list.map((artist, position) => {
    const targetId = listedArtistId(artist, input, singleArtist);
    return (
      <Fragment key={`${position}:${artist.id}:${artist.name}`}>
        {position === 0 ? null : <ArtistSeparator label={input.separator} />}
        <ArtistName
          name={artist.name}
          artistId={targetId}
          onNavigate={input.onNavigate}
        />
      </Fragment>
    );
  });
}

function splitContent(input: LinkInput): ReactNode {
  const text = linkText(input.name, input.artists);
  if (!text) return null;
  if (isArtistId(input.artistId)) {
    return (
      <ArtistName
        name={text}
        artistId={input.artistId}
        onNavigate={input.onNavigate}
      />
    );
  }
  const parts = text
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return parts.map((part, position) => (
    <Fragment key={`${part}-${position}`}>
      {position === 0 ? null : <ArtistSeparator label={input.separator} />}
      <ArtistName name={part} onNavigate={input.onNavigate} />
    </Fragment>
  ));
}

function pickContent(input: LinkInput): ReactNode {
  if (input.plain) return plainContent(input);
  const list = input.artistList;
  if (list && list.length > 0) return listedContent(input, list);
  return splitContent(input);
}

/** the edge fade a clipped link carries while it can still be scrolled, on hover or at rest */
function edgeMaskStyle(scrollable: boolean, hovered: boolean) {
  if (!scrollable) return undefined;
  const mask = hovered ? MASK_EDGE_FADE : MASK_EDGE;
  return {
    maskImage: mask,
    WebkitMaskImage: mask,
    transition: MASK_TRANSITION,
  };
}

export default function ArtistLink({
  name,
  artistId,
  artists,
  artistList,
  className = "",
  separator = ", ",
  onNavigate,
  plain = false,
}: ArtistLinkProps) {
  const outerRef = useRef<HTMLSpanElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [delta, setDelta] = useState(0);
  const [hovered, setHovered] = useState(false);

  /** how far the inner line reaches past the visible edge of the outer one */
  const measure = useCallback(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const overflow = inner.scrollWidth - outer.clientWidth;
    setDelta(overflow > 0 ? overflow : 0);
  }, []);

  useLayoutEffect(() => {
    measure();
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [measure]);

  const content = pickContent({
    name,
    artistId,
    artists,
    artistList,
    separator,
    onNavigate,
    plain,
  });
  if (content === null) return null;

  const scrollable = delta > 0;
  const rolled = hovered && scrollable;
  const innerStyle = {
    transform: rolled ? `translateX(-${delta + 6}px)` : "translateX(0)",
    transition: hovered
      ? `transform ${Math.max(800, delta * 14)}ms linear`
      : INNER_STYLE_CLASS,
  };

  return (
    <span
      ref={outerRef}
      className={`relative inline-flex items-center min-w-0 max-w-full overflow-hidden text-left ${className}`}
      style={edgeMaskStyle(scrollable, hovered)}
      onMouseEnter={() => {
        measure();
        setHovered(true);
      }}
      onMouseLeave={() => setHovered(false)}
    >
      <span ref={innerRef} className={INNER_CLASS} style={innerStyle}>
        {content}
      </span>
    </span>
  );
}
