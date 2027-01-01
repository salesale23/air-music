import { normalizeTrackString } from "./phonetic";
import { VERSION_PATTERNS } from "./versionTags";

/**
 * Title cleanup for matching: strips file extensions, handles/tags, producer
 * credits, promo phrases, edition notes and version markers, leaving the
 * comparable core of a track title.
 */
const JUNK_RULES: Array<{ pattern: RegExp }> = [
  { pattern: /\.(?:mp3|wav|flac|m4a|aac|ogg)\b/gi },
  { pattern: /(?:\(|\[|\{)?\s*(?:tgk|tg|t\.me|vk\.com|soundcloud\.com|soundcloud|instagram\.com|instagram|insta|inst|twitter\.com|x\.com)\s*[:/]?\s*[^)\]}]+(?:\)|\]|\})?/giu },
  { pattern: /@[\w.-]+/gu },
  { pattern: /(?:\(|\[|\{)?\s*(?:prod(?:uced)?\s+by|beat\s+by|prod\b\.?|beat\b\.?)\s*[:/]?\s*[^)\]}]+(?:\)|\]|\})?/giu },
  { pattern: /(?:\(|\[|\{)\s*(?:free\s*(?:dl|download)|download(?:\s*link)?|free\s*beat|link\s+in\s+(?:bio|desc(?:ription)?)|out\s+now|stream\s+now|buy\s+now|premiere|exclusive|clip\s+officiel|official\s+video|official\s+audio|official\s+music\s+video|music\s+video|lyric\s+video|visualizer|official\s+visualizer|audio\s+visualizer|og\s+version|og\s+beat|full\s+version|hq|hd|4k)[^)\]}]*[)\]}]/giu },
  { pattern: /\s*[([{]\s*(?:remaster(?:ed)?(?:\s*\d{4})?|ремастеринг(?:\s*\d{4})?|deluxe(?:\s+edition)?|anniversary(?:\s+edition)?|original\s+mix|album\s+version|single\s+version|ost|soundtrack|из\s+(?:телесериала|фильма|к\/ф)[^)\]}]*)[^)\]}]*[)\]}]/giu },
  { pattern: /\s*[-–—|]\s*(?:out\s+now|premiere|exclusive|free\s*dl|official\s*video|visualizer|audio|remaster(?:ed)?|ремастеринг|prod\s+by[^\s]+).*$/iu },
  { pattern: /\*+[^*]+\*+/gu },
  { pattern: /\(\s*\)|\[\s*\]|\{\s*\}/gu },
];

const SEARCH_TITLE_SWEEP: Array<[RegExp, string]> = [
  [/[([]\s*(?:official\s+(?:music\s+)?(?:video|audio)|visualizer|lyrics?|audio|hd|4k|mood\s+video|music\s+video|best\s+part)\s*[)\]]/gi, " "],
  [/[([]\s*p(?:rod)?(?:\.|uced)?\s+by\s+[^)\]]+[)\]]/gi, " "],
  [/\[\s*p\.[^\]]+\]/gi, " "],
  [/@\w+/g, " "],
  [/[([]\s*(?:explicit|e|18\+)\s*[)\]]/gi, " "],
];

const squeeze = (value: string) => value.replace(/\s+/g, " ").trim();

export function stripJunk(value: string): string {
  let result = value;
  for (const { pattern } of JUNK_RULES) result = result.replace(pattern, "");
  return squeeze(result);
}

export function cleanSearchTitle(title: string): string {
  let result = title;
  for (const [pattern, replacement] of SEARCH_TITLE_SWEEP) result = result.replace(pattern, replacement);
  return squeeze(result);
}

const FEATURE_TAIL = /[([{]?\s*(?:feat\.?|ft\.?|with)\s+[^)\]}]+[)\]}]?/giu;
const VERSION_TAIL = /\s*[-–—]\s*(?:mono|stereo|remaster(?:ed)?(?:\s*\d{4})?|ремастеринг|live(?:\s+at[^)]+)?|acoustic|instrumental|radio\s+edit|single\s+version|original\s+mix|album\s+version)\b.*$/iu;

export function cleanBaseTitle(value: string): string {
  let result = stripJunk(value).replace(FEATURE_TAIL, "").replace(VERSION_TAIL, "");
  for (const { regex } of VERSION_PATTERNS) result = result.replace(regex, "");
  return normalizeTrackString(result);
}

export function cleanTitle(value: string): string {
  return cleanBaseTitle(value);
}

export function tokens(value: string): Set<string> {
  return new Set(cleanBaseTitle(value).split(" ").filter((token) => token.length >= 1));
}

export function overlap(left: string, right: string): number {
  const a = tokens(left);
  const b = tokens(right);
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const token of a) if (b.has(token)) common++;
  return common / new Set([...a, ...b]).size;
}