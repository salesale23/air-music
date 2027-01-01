import { parseScript, type ESTree } from "meriyah";
import { findUrlFactory, type UrlFactory } from "./n-factory.js";

/**
 * Solves YouTube's `n` parameter using the TV player itself.
 *
 * The player script is downloaded once per player id, its wrapper body is
 * located, and the URL factory is exposed on `globalThis` by splicing an
 * assignment into the script right before evaluation. Each value is then
 * pushed through a URL object built by that factory: set `n`, invoke the
 * transform method the URL object carries, read `n` back.
 */

const PLAYER_PATHS = [
  "tv-player-ias-tcl.vflset/tv-player-ias-tcl.js",
  "tv-player-ias.vflset/tv-player-ias.js",
] as const;

const SKIPPED_MEMBERS = new Set(["constructor", "set", "get", "clone"]);
const PROBE_URL = "https://youtube.com/watch?v=air";
const SOLVED_SHAPE = /^[\w-]+$/;

interface PlayerUrl {
  set: (key: string, value: string) => void;
  get: (key: string) => unknown;
}

type UrlBuilder = (...args: Array<number | string>) => PlayerUrl;

interface LoadedPlayer {
  signatureTimestamp: number;
  factory: UrlFactory;
  build: UrlBuilder;
}

export interface SolveResult {
  signatureTimestamp: number;
  values: string[];
}

const inFlight = new Map<string, Promise<LoadedPlayer>>();

async function downloadPlayer(playerId: string): Promise<string> {
  for (const playerPath of PLAYER_PATHS) {
    const response = await fetch("/s/player/" + playerId + "/" + playerPath);
    if (response.ok) return response.text();
  }
  throw new Error("YouTube TV player " + playerId + " is unavailable");
}

/** The player wraps everything in one big function call; return its body. */
function wrapperBody(program: ESTree.Program): ESTree.BlockStatement {
  for (const statement of program.body) {
    if (statement.type !== "ExpressionStatement") continue;
    const call = statement.expression;
    if (call.type !== "CallExpression") continue;
    const head =
      call.callee.type === "MemberExpression" ? call.callee.object : call.callee;
    if (head.type === "FunctionExpression" && head.body) return head.body;
  }
  throw new Error("YouTube TV player has an unexpected layout");
}

function exposeFactory(source: string, body: ESTree.BlockStatement, playerId: string): UrlBuilder {
  const factory = findUrlFactory(body.body);
  if (!factory) throw new Error("YouTube TV player url factory not found");
  const slot = "__airUrlFactory_" + playerId.replace(/\W/g, "_");
  const insertAt = (body.range?.[1] ?? source.length) - 1;
  const instrumented =
    source.slice(0, insertAt) +
    ";globalThis." + slot + "=" + factory.name + ";" +
    source.slice(insertAt);
  new Function(instrumented).call(globalThis);
  const builder: unknown = Reflect.get(globalThis, slot);
  if (typeof builder !== "function") {
    throw new Error("YouTube TV player url factory is not callable");
  }
  return builder as UrlBuilder;
}

async function loadPlayer(playerId: string): Promise<LoadedPlayer> {
  const source = await downloadPlayer(playerId);
  const stamp = /signatureTimestamp:(\d+)/.exec(source)?.[1];
  const signatureTimestamp = stamp === undefined ? NaN : Number(stamp);
  if (!Number.isFinite(signatureTimestamp)) {
    throw new Error("YouTube TV player has no signature timestamp");
  }
  const body = wrapperBody(parseScript(source, { ranges: true }));
  const factory = findUrlFactory(body.body);
  if (!factory) throw new Error("YouTube TV player url factory not found");
  const build = exposeFactory(source, body, playerId);
  return { signatureTimestamp, factory, build };
}

function findTransform(url: PlayerUrl): (...args: never[]) => unknown {
  const prototype: object = Object.getPrototypeOf(url);
  const memberNames = [
    ...Object.keys(prototype),
    ...Object.getOwnPropertyNames(prototype),
  ];
  const name = memberNames.find(
    (candidate) =>
      !SKIPPED_MEMBERS.has(candidate) &&
      typeof Reflect.get(url, candidate) === "function",
  );
  const transform: unknown = name ? Reflect.get(url, name) : undefined;
  if (typeof transform !== "function") {
    throw new Error("YouTube TV player url has no transform");
  }
  return transform as (...args: never[]) => unknown;
}

function transformValue(player: LoadedPlayer, value: string): string {
  const url = player.build(...player.factory.args, PROBE_URL);
  url.set("n", value);
  Reflect.apply(findTransform(url), url, []);
  const result = String(url.get("n") ?? "");
  if (!result || result === value || !SOLVED_SHAPE.test(result)) {
    throw new Error("YouTube TV player returned an invalid n value");
  }
  return result;
}

export async function solveN(playerId: string, values: string[]): Promise<SolveResult> {
  let loading = inFlight.get(playerId);
  if (!loading) {
    loading = loadPlayer(playerId);
    inFlight.set(playerId, loading);
    loading.catch(() => inFlight.delete(playerId));
  }
  const player = await loading;
  return {
    signatureTimestamp: player.signatureTimestamp,
    values: values.map((value) => transformValue(player, value)),
  };
}