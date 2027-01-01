import { memo, useEffect, useRef } from "react";
import { useLowQualityMode } from "@/shared/lib/lowQuality";
import {
  isWindowVisible,
  onWindowVisibilityChange,
} from "@/shared/utils/windowVisibility";

// Ambient loop pacing: there is no need to follow the display refresh rate
// (144 Hz panels are common). The glyph runs at 30 fps while it reacts to
// playback or hover, and drops to 15 fps while idle.
const ACTIVE_FRAME_MS = 1000 / 30;
const IDLE_FRAME_MS = 1000 / 15;
const FRAME_MARGIN_MS = 2;

/**
 * Halftone dot-matrix swirl, traced cell by cell from the redesign reference
 * picture (the "set up My Sound" button in the hero corner).
 * One character per lattice cell: missing trailing cells and "0" mean no dot,
 * "1"-"9" and "A"-"Z" give the dot radius in base 36 ("Z" = widest dot).
 */
const GLYPH_ROWS: readonly string[] = [
  "00000000000000CHKMNMKHD",
  "000000000009FMRUVWVVTROLG8",
  "0000000000DMSVXXWVSPNMLLLIC",
  "000000000GPVWXXVQMEA0000AEHD",
  "00000000HRVXXXUOF4000000007EB",
  "0000000FQWWXWUMA0000000000009",
  "000000BPVWXXUMA000000000000003",
  "000000JTWWWVOC00000000008EHJKJHD5",
  "00000BPWWWWUI000000000CIOSVVWVTOLH9",
  "00000HSWXXWQC0000000BIQVWWWXVUUSQOJD",
  "00000LUWXWWO0000000ENSVXXWURNMJHIIJJE",
  "00005NVWXWVM000000FPVWWWUQMHB000008EF6",
  "0000APWWWWUK00000GPUWWVTOHA00000000099",
  "0000AOVWXWUL0000GQVWWVRKB",
  "00000NVXXWVM000HPVWWVQJ",
  "00000KUWWWVO7AJRVWWUQJ4",
  "B8000FSVWWTNKNTVWWTPJ6",
  "9ED87BNUVTQSUVWWWTOG00000000005",
  "0AHJKKMSSWXYYXXVRME0000000000BC",
  "009GMQSWYYYZYXVQJ70000000000DF",
  "0000AGLQWXYYXWTLC0000000007FHB",
  "0000003CLSVXXWVUNG9000007FJJF",
  "000000000JRWXWXWVSNJGEEHMMMF",
  "0000000000FQVVWWWWVUSQQQOLE",
  "00000000000CKQUUVVVTTSQNI9",
  "0000000000000CIMOQQPNKFA",
  "00000000000000008ABB5",
];

const COLS = 38;
const ROWS = GLYPH_ROWS.length;
// widest dot radius (10.05 px) over the lattice pitch (21.7 px) in the reference
const MAX_DOT_RATIO = 0.463;
const ZERO = "0".charCodeAt(0);
const NINE = "9".charCodeAt(0);
const UPPER_A = "A".charCodeAt(0);

// Density per lattice cell, 0 = no dot .. 35 = widest dot, flattened row-major.
const DOT_VALUES: Uint8Array = (() => {
  const cells = new Uint8Array(COLS * ROWS);
  GLYPH_ROWS.forEach((row, y) => {
    const limit = Math.min(COLS, row.length);
    for (let x = 0; x < limit; x++) {
      const code = row.charCodeAt(x);
      let value = 0;
      if (code >= ZERO && code <= NINE) value = code - ZERO;
      else if (code >= UPPER_A) value = code - UPPER_A + 10;
      cells[y * COLS + x] = value;
    }
  });
  return cells;
})();

export interface WaveGlyphProps {
  playing?: boolean;
  className?: string;
}

function readAccentColor(): string {
  const root = document.documentElement;
  // the redesign accent (purple) paints the glyph; the literal is only a fallback
  return getComputedStyle(root).getPropertyValue("--rd-accent").trim() || "#b873ff";
}

/**
 * Halftone dot-matrix swirl: the "set up My Sound" glyph.
 * A lattice of purple dots whose sizes follow the reference artwork; the dots
 * breathe slowly while idle and carry a stronger ripple while a wave plays
 * or the pointer is over the glyph.
 */
function WaveGlyph({ playing = false, className = "" }: WaveGlyphProps) {
  const lowQuality = useLowQualityMode();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(playing);
  const hoveredRef = useRef(false);

  playingRef.current = playing;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let accentColor = readAccentColor();

    // low quality keeps the glyph as a still frame, same as reduced motion
    const stillMode =
      lowQuality ||
      (typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = 0;
    let height = 0;
    let cell = 0;
    let originX = 0;
    let originY = 0;

    const syncMetrics = () => {
      const nextW = Math.max(1, Math.round(canvas.clientWidth));
      const nextH = Math.max(1, Math.round(canvas.clientHeight));
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      if (nextW === width && nextH === height && nextDpr === dpr) return;
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      // square lattice, centred; the swirl keeps the proportions of the reference
      cell = Math.min(width / COLS, height / ROWS);
      originX = (width - COLS * cell) / 2 + cell / 2;
      originY = (height - ROWS * cell) / 2 + cell / 2;
    };

    syncMetrics();

    let rafId = 0;
    let lastTs = performance.now();
    let phase = 0;
    let energy = playingRef.current ? 1 : 0;
    let hover = 0;
    let inView = true;
    let focused = document.hasFocus();

    // Pause on minimize/hide, when scrolled out of view, and while the app is
    // not in front: this is decoration, so a frozen frame is fine.
    const shouldAnimate = () =>
      !stillMode && inView && focused && isWindowVisible();

    const frameBudget = () =>
      playingRef.current || hoveredRef.current || energy > 0.05
        ? ACTIVE_FRAME_MS
        : IDLE_FRAME_MS;

    const loop = (now: number) => {
      rafId = 0;
      if (!shouldAnimate()) return;
      rafId = requestAnimationFrame(loop);
      if (now - lastTs < frameBudget() - FRAME_MARGIN_MS) return;
      drawFrame(now);
    };

    const drawFrame = (now: number) => {
      syncMetrics();
      if (width <= 1 || height <= 1 || cell <= 0) return;

      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      const energyGoal = playingRef.current ? 1 : 0;
      const hoverGoal = hoveredRef.current ? 1 : 0;
      energy += (energyGoal - energy) * Math.min(1, dt * 5);
      hover += (hoverGoal - hover) * Math.min(1, dt * 8);
      if (!stillMode) {
        phase += dt * (0.75 + energy * 1.15 + hover * 0.35);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = accentColor;
      ctx.beginPath();

      const radiusUnit = cell * MAX_DOT_RATIO;
      const swell = 1 + hover * 0.06 + energy * 0.05;
      const waveAmp = 0.035 + energy * 0.075;
      // idle: one slow diagonal ripple; playing: a faster, stronger wave
      const waveSpeed = 1.4 + energy * 1.3;

      for (let row = 0; row < ROWS; row++) {
        const py = originY + row * cell;
        for (let col = 0; col < COLS; col++) {
          const value = DOT_VALUES[row * COLS + col] ?? 0;
          if (value === 0) continue;

          const base = value / 35;
          const ripple = stillMode
            ? 0
            : Math.sin(col * 0.52 + row * 0.36 - phase * waveSpeed);
          const radius = base * radiusUnit * (swell + waveAmp * ripple);
          if (radius < 0.2) continue;

          const px = originX + col * cell;
          ctx.moveTo(px + radius, py);
          ctx.arc(px, py, radius, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    };

    const start = () => {
      if (rafId || !shouldAnimate()) return;
      lastTs = performance.now();
      rafId = requestAnimationFrame(loop);
    };

    const stop = () => {
      cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const sync = () => (shouldAnimate() ? start() : stop());

    const stopWatchingVisibility = onWindowVisibilityChange(sync);

    const resizeObserver = new ResizeObserver(() => {
      syncMetrics();
      if (stillMode) drawFrame(performance.now());
      else start();
    });
    resizeObserver.observe(canvas);

    // scrolled out of view (the home feed scrolls past the hero): stop drawing
    const viewObserver = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? true;
      sync();
    });
    viewObserver.observe(canvas);

    const handleFocus = () => {
      focused = true;
      sync();
    };
    const handleBlur = () => {
      focused = false;
      sync();
    };
    window.addEventListener("focus", handleFocus);
    window.addEventListener("blur", handleBlur);

    const themeObserver = new MutationObserver(() => {
      accentColor = readAccentColor();
      if (stillMode) drawFrame(performance.now());
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    });

    if (stillMode) {
      drawFrame(performance.now());
    } else {
      start();
    }

    return () => {
      resizeObserver.disconnect();
      viewObserver.disconnect();
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("blur", handleBlur);
      themeObserver.disconnect();
      stopWatchingVisibility();
      stop();
    };
  }, [lowQuality]);

  return (
    <canvas
      ref={canvasRef}
      onPointerEnter={() => {
        hoveredRef.current = true;
      }}
      onPointerLeave={() => {
        hoveredRef.current = false;
      }}
      className={`block h-full w-full select-none ${className}`.trim()}
    />
  );
}

export default memo(WaveGlyph);
