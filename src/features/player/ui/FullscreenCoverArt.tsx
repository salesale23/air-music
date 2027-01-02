import { MusicNote } from "@solar-icons/react";
import {
  AnimatePresence,
  motion,
  useIsPresent,
} from "framer-motion";
import { useEffect, useLayoutEffect, useRef } from "react";
import { useCoverReady, CoverImage } from "@/features/covers";
import { useAnimationsEnabled } from "@/shared/lib/animations";
import { cn } from "@/shared/lib";
import { usePlayerStore } from "../store/playerStore";
import { useFullscreenHighQualityCover } from "../hooks/useFullscreenHqCover";

// Motion presets and class tokens for the fullscreen artwork crossfade.
const SHELL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const SHELL_TRANSITION = { duration: 0.5, ease: SHELL_EASE };
const CROSSFADE_EASE = "easeOut" as const;
const CROSSFADE_TRANSITION = { duration: 0.2, ease: CROSSFADE_EASE };
const BLUR_HIDDEN = "blur(8px)";
const BLUR_VISIBLE = "blur(0px)";
const FRAME_HIDDEN = { opacity: 0, filter: BLUR_HIDDEN };
const FRAME_SHOWN = { opacity: 1, filter: BLUR_VISIBLE };

// the cover glides and grows out of the bottom player's poster when the
// fullscreen player opens, and shrinks back toward it while the sheet closes
const MINI_COVER_SELECTOR = "[data-air-mini-cover]";
const FULLSCREEN_OVERLAY_SELECTOR = "[data-air-fullscreen-overlay]";
const FLIP_ENTER_MS = 460;
// starts once the fullscreen sheet has nearly finished sliding up, so the cover
// rises with the sheet to the bottom player's poster and then glides into place
const FLIP_ENTER_DELAY_MS = 240;
const FLIP_EXIT_MS = 260;
const FLIP_ENTER_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const FLIP_EXIT_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";
const REST_TRANSFORM = "translate(0px, 0px) scale(1)";

interface FlipOffset {
  dx: number;
  dy: number;
  scale: number;
}

const flipTransform = ({ dx, dy, scale }: FlipOffset) =>
  `translate(${dx}px, ${dy}px) scale(${scale})`;

function readOverlayShift(shell: HTMLElement): { x: number; y: number } {
  const overlay = shell.closest(FULLSCREEN_OVERLAY_SELECTOR);
  if (!overlay) return { x: 0, y: 0 };
  const transform = getComputedStyle(overlay).transform;
  if (!transform || transform === "none") return { x: 0, y: 0 };
  try {
    const matrix = new DOMMatrixReadOnly(transform);
    return { x: matrix.m41, y: matrix.m42 };
  } catch {
    return { x: 0, y: 0 };
  }
}

/**
 * Offset (in the shell's own coordinates) that puts the cover exactly over the
 * bottom player's poster in the overlay's resting position. While the overlay
 * is slid down by its own height its shift is added back, so the result is the
 * same whether the slide has started yet or not.
 */
function measureFlip(
  shell: HTMLElement | null,
  addOverlayShift: boolean,
): FlipOffset | null {
  if (!shell || typeof document === "undefined") return null;
  const poster = document.querySelector<HTMLElement>(MINI_COVER_SELECTOR);
  if (!poster) return null;
  const cover = shell.getBoundingClientRect();
  const mini = poster.getBoundingClientRect();
  if (cover.width <= 0 || mini.width <= 0) return null;
  const shift = addOverlayShift
    ? readOverlayShift(shell)
    : { x: 0, y: 0 };
  return {
    dx:
      mini.left +
      mini.width / 2 -
      (cover.left + cover.width / 2) +
      shift.x,
    dy: mini.top + mini.height / 2 - (cover.top + cover.height / 2) + shift.y,
    scale: mini.width / cover.width,
  };
}

function isVisibleFlip(flip: FlipOffset): boolean {
  return (
    Math.abs(flip.dx) > 0.5 ||
    Math.abs(flip.dy) > 0.5 ||
    Math.abs(flip.scale - 1) > 0.01
  );
}

const COVER_RADIUS = 18;
const PLACEHOLDER_SIZE = 64;
const EMPTY_COVER = "";
const EMPTY_TITLE = "";
const FALLBACK_KEY = "empty";
const SHELL_CLASS =
  "relative aspect-square w-full shrink-0 overflow-hidden border border-rd-outline-variant bg-rd-surface-container shadow-[0_24px_60px_-12px_rgba(0,0,0,0.7)]";
const PULSE_CLASS = "animate-pulse";
const ART_CLASS = "absolute inset-0";
const IMAGE_CLASS = "rounded-item object-cover";
const PLACEHOLDER_CLASS =
  "flex h-full w-full items-center justify-center bg-rd-surface-high text-rd-on-surface-variant";

interface FullscreenCoverArtProps {
  sizes: string;
}

export function FullscreenCoverArt({ sizes }: FullscreenCoverArtProps) {
  const track = usePlayerStore((state) => state.currentTrack);
  const coverUrl = track?.coverUrl || EMPTY_COVER;
  // Fullscreen only: switch to the highest quality cover once it has loaded and checked out.
  const hqCoverUrl = useFullscreenHighQualityCover();
  const displayCoverUrl = hqCoverUrl || coverUrl;
  const isCoverLoaded = useCoverReady(displayCoverUrl);
  const frameKey = track?.id || coverUrl || FALLBACK_KEY;
  const calmMotion = !useAnimationsEnabled();
  const isPresent = useIsPresent();
  const shellRef = useRef<HTMLDivElement | null>(null);
  const enterAnimationRef = useRef<Animation | null>(null);
  const exitAnimationRef = useRef<Animation | null>(null);
  const enteredRef = useRef(false);

  // grow from the bottom player's poster into place (before the first paint)
  useLayoutEffect(() => {
    if (enteredRef.current) return;
    enteredRef.current = true;
    const shell = shellRef.current;
    if (!shell || calmMotion || typeof shell.animate !== "function") return;
    const flip = measureFlip(shell, true);
    if (!flip || !isVisibleFlip(flip)) return;
    const animation = shell.animate(
      [
        { transform: flipTransform(flip) },
        { transform: REST_TRANSFORM },
      ],
      {
        delay: FLIP_ENTER_DELAY_MS,
        duration: FLIP_ENTER_MS,
        easing: FLIP_ENTER_EASING,
        fill: "both",
      },
    );
    enterAnimationRef.current = animation;
    animation.onfinish = () => {
      animation.cancel();
      if (enterAnimationRef.current === animation) {
        enterAnimationRef.current = null;
      }
    };
  }, [calmMotion]);

  // reverse while the fullscreen sheet slides away
  useLayoutEffect(() => {
    if (isPresent || calmMotion) return;
    const shell = shellRef.current;
    if (!shell || typeof shell.animate !== "function") return;
    enterAnimationRef.current?.cancel();
    const flip = measureFlip(shell, true);
    if (!flip || !isVisibleFlip(flip)) return;
    const animation = shell.animate(
      [
        { transform: REST_TRANSFORM },
        { transform: flipTransform(flip) },
      ],
      {
        duration: FLIP_EXIT_MS,
        easing: FLIP_EXIT_EASING,
        fill: "forwards",
      },
    );
    exitAnimationRef.current = animation;
    return () => {
      animation.cancel();
      if (exitAnimationRef.current === animation) {
        exitAnimationRef.current = null;
      }
    };
  }, [isPresent, calmMotion]);

  useEffect(
    () => () => {
      enterAnimationRef.current?.cancel();
      exitAnimationRef.current?.cancel();
    },
    [],
  );

  return (
    <motion.div
      ref={shellRef}
      layout
      transition={SHELL_TRANSITION}
      style={{ borderRadius: COVER_RADIUS }}
      className={cn(SHELL_CLASS, coverUrl && !isCoverLoaded && PULSE_CLASS)}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={frameKey}
          initial={FRAME_HIDDEN}
          animate={FRAME_SHOWN}
          exit={FRAME_HIDDEN}
          transition={CROSSFADE_TRANSITION}
          className={ART_CLASS}
        >
          {coverUrl ? (
            <CoverImage
              key={displayCoverUrl}
              src={displayCoverUrl}
              alt={track?.title || EMPTY_TITLE}
              fill
              sizes={sizes}
              priority
              unoptimized
              className={IMAGE_CLASS}
            />
          ) : (
            <div className={PLACEHOLDER_CLASS}>
              <MusicNote size={PLACEHOLDER_SIZE} />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </motion.div>
  );
}
