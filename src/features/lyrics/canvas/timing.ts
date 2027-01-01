import { clamp01, cssEase } from "./easing";
import { exitFade, isExiting, lineExitMs } from "./exitClock";
import type { LyricLineModel, LyricToken } from "./types";

// timings and sweep geometry for token karaoke highlighting
const SWEEP_LEAD_RATIO = 0.1;
const SWEEP_DURATION_RATIO = 1.6;
const SWEEP_FROM = -0.2;
const SWEEP_TO = 1.4;
const SWEEP_TRAIL = 0.1;
const FADE_IN_MS = 330;
const SETUP_EARLY_MS = 2000;
const LONG_WORD_MS = 1500;
const GLOW_RATIO = 1.2;
const GLOW_MIN_MS = 1200;
const GLOW_RADIUS_REM = 0.8;
const SETTLE_MARGIN_MS = 50;

export interface TokenHighlight {
  opacity: number;
  solid: number;
  clear: number;
  glowRem: number;
}

export function isLineSelected(line: LyricLineModel, timeMs: number) {
  return timeMs + SETUP_EARLY_MS >= line.startMs && timeMs < lineExitMs(line);
}

function sweepProgress(token: LyricToken, elapsedMs: number): number {
  const sweepMs = token.durationMs * SWEEP_DURATION_RATIO;
  const leadMs = token.durationMs * SWEEP_LEAD_RATIO;
  const sweepTime = Math.min(elapsedMs + leadMs, sweepMs);
  return SWEEP_FROM + ((SWEEP_TO - SWEEP_FROM) * sweepTime) / sweepMs;
}

function glowRadiusAt(token: LyricToken, elapsedMs: number): number {
  if (token.durationMs <= LONG_WORD_MS) return 0;
  const glowMs = Math.max(token.durationMs * GLOW_RATIO, GLOW_MIN_MS);
  if (elapsedMs >= glowMs) return 0;
  return GLOW_RADIUS_REM * (1 - cssEase(elapsedMs / glowMs));
}

// fully swept token: used while fading out and for instant tokens
function settledHighlight(opacity: number): TokenHighlight {
  return {
    opacity,
    solid: SWEEP_TO,
    clear: SWEEP_TO,
    glowRem: 0,
  };
}

export function tokenHighlight(
  token: LyricToken,
  line: LyricLineModel,
  timeMs: number,
  now: number,
): TokenHighlight | null {
  const exitMs = lineExitMs(line);
  if (timeMs < token.startMs || token.startMs > exitMs) return null;
  const elapsedMs = timeMs - token.startMs;
  if (timeMs >= exitMs) {
    const opacity = exitFade(line, timeMs, now);
    if (opacity <= 0) return null;
    return settledHighlight(opacity);
  }
  const { durationMs } = token;
  if (durationMs <= 0) {
    const opacity = cssEase(clamp01(elapsedMs / FADE_IN_MS));
    return settledHighlight(opacity);
  }
  const solid = sweepProgress(token, elapsedMs);
  return {
    opacity: 1,
    solid,
    clear: solid + SWEEP_TRAIL,
    glowRem: glowRadiusAt(token, elapsedMs),
  };
}

function settleDurationMs(token: LyricToken): number {
  const { durationMs } = token;
  if (durationMs <= 0) return FADE_IN_MS;
  const sweepMs = durationMs * SWEEP_DURATION_RATIO;
  if (durationMs <= LONG_WORD_MS) return sweepMs;
  return Math.max(sweepMs, durationMs * GLOW_RATIO, GLOW_MIN_MS);
}

export function isLineAnimating(
  line: LyricLineModel,
  timeMs: number,
  now: number,
) {
  // evaluated before the exit check as well, so a replayed line drops its
  // previous exit and fades out again rather than losing the highlight at once
  const exiting = isExiting(line, timeMs, now);
  if (timeMs >= lineExitMs(line)) return exiting;
  if (!isLineSelected(line, timeMs)) return false;
  if (line.instrumental) return true;
  return line.tokens.some((token) => {
    if (token.space) return false;
    const settleMs = token.startMs + settleDurationMs(token);
    return (
      timeMs >= token.startMs - SETTLE_MARGIN_MS &&
      timeMs <= settleMs + SETTLE_MARGIN_MS
    );
  });
}

export { lineExitMs };
