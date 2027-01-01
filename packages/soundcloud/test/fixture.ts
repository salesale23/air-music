import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

// Folder inside the package that holds the recorded gzipped responses.
const FIXTURE_DIR = "fixtures";

/**
 * Loads a recorded SoundCloud API v2 response kept in the test fixtures folder
 * (captured 2026-11-04 and trimmed: tracking params, menus and long lists cut).
 * Re-record one whenever the upstream shape read by the mappers changes.
 */
export function fixture(name: string): unknown {
  const file = join(import.meta.dirname, FIXTURE_DIR, `${name}.json.gz`);
  const compressed = readFileSync(file);
  const text = gunzipSync(compressed).toString();
  return JSON.parse(text);
}
