import type { JsonRecord } from "@air/shared/json";

/**
 * Play/view counts as YouTube Music writes them (requests ask for hl=en):
 * "1.6B plays", "884M views", "3.7 billion plays", "1,234 plays".
 */

const COUNT_PATTERN = /^([\d][\d,]*(?:\.\d+)?)\s*(k|m|b|thousand|million|billion)?\s+(?:plays?|views?)$/i;

const UNIT_SCALE: Readonly<Record<string, number>> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  billion: 1e9,
};

export function parsePlayCount(text: string): number | undefined {
  const match = COUNT_PATTERN.exec(text.trim());
  if (!match) return undefined;
  const base = Number(match[1]!.replace(/,/g, ""));
  if (!Number.isFinite(base)) return undefined;
  const unit = match[2]?.toLowerCase();
  return Math.round(base * (unit ? UNIT_SCALE[unit]! : 1));
}

export function isPlayCountText(text: string): boolean {
  return parsePlayCount(text) !== undefined;
}

export function playsFromRuns(runs: JsonRecord[]): number | undefined {
  for (const run of runs) {
    if (typeof run.text !== "string") continue;
    const plays = parsePlayCount(run.text);
    if (plays !== undefined) return plays;
  }
  return undefined;
}