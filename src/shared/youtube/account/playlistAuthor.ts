import type { JsonRecord } from "@/shared/utils/json";
import { getText } from "@air/ytmusic";
import { lineItemTexts } from "./tvTiles";

const BULLET = "•";
/** labels YouTube puts in the byline slot where a creator name would otherwise be */
const GENERIC_LABELS = new Set([
  "Auto playlist",
  "Playlist",
  "Album",
  "EP",
  "Single",
]);
/** counts, years, update stamps and visibility words: everything but a name */
const METADATA_ONLY =
  /^(\d[\d,.]*\s*\w*\s+(songs?|videos?|tracks?)|\d{4}|Updated .+|Private|Public|Unlisted)$/i;

function bylineValues(entity: JsonRecord | undefined): string[] {
  const values: string[] = [];
  for (const text of lineItemTexts(entity?.bylines)) {
    const value = getText(text);
    if (value && value !== BULLET) values.push(value);
  }
  return values;
}

export function parsePlaylistAuthor(
  entity: JsonRecord | undefined,
): string | undefined {
  return bylineValues(entity).find(
    (value) => !GENERIC_LABELS.has(value) && !METADATA_ONLY.test(value),
  );
}
