/**
 * Runs a snippet extracted from the YouTube player (the decipher and
 * `n`-transform functions youtubei.js pulls out) in the main process.
 *
 * The snippet expects a `process(n, sp, sig)` function to produce the
 * transformed values. Arguments are passed in as function parameters so
 * locals inside the snippet cannot shadow them. Compiled snippets are
 * cached briefly — the same player is solved repeatedly during playback.
 */

type TransformFn = (n: string, sp: string, sig: string) => unknown;

const CACHE_LIMIT = 4;
const cache = new Map<string, TransformFn>();

function compileSnippet(script: string): TransformFn {
  const hit = cache.get(script);
  if (hit) return hit;

  const factory = new Function(
    "airN",
    "airSp",
    "airSig",
    script + "\nreturn process(airN, airSp, airSig);",
  ) as TransformFn;
  cache.set(script, factory);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return factory;
}

export interface PlayerEvalEnv {
  n: string;
  sp: string;
  sig: string;
}

/** Only plain string fields travel back over IPC. */
export function evalPlayerScript(
  script: string,
  env: PlayerEvalEnv,
): Record<string, string> {
  const produced = compileSnippet(script)(env.n, env.sp, env.sig);
  const fields: Record<string, string> = {};
  if (produced && typeof produced === "object") {
    for (const [key, value] of Object.entries(produced)) {
      if (typeof value === "string") fields[key] = value;
    }
  }
  return fields;
}