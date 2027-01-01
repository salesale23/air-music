import { BotGuardClient } from "bgutils-js/botguard";
import { callBackend } from "./backend.js";
import { WebPoMinter } from "bgutils-js/webpo";

/**
 * BotGuard-backed PO token minters.
 *
 * A challenge arrives as a program plus an interpreter (inline script or a
 * URL to fetch, which the Rust side downloads from Google's hosts only).
 * Running it produces a signed snapshot; exchanging that snapshot for an
 * integrity token yields a minter that can mint PO tokens until the token
 * nears expiry.
 */

const REFRESH_MARGIN_MS = 10 * 60 * 1000;
const DEFAULT_TTL_MS = 6 * 60 * 60 * 1000;
const MINIMUM_LIFETIME_MS = 60_000;

export interface BotguardChallenge {
  program: string;
  globalName: string;
  interpreterUrl?: string;
  interpreterScript?: string;
}

export interface IntegrityToken {
  token: string;
  ttlSeconds?: number;
}

export interface MinterEntry {
  minter: WebPoMinter;
  expiresAt: number;
}

interface RawChallenge {
  interpreterUrl?: {
    privateDoNotAccessOrElseTrustedResourceUrlWrappedValue?: string;
  };
  interpreterJavascript?: {
    privateDoNotAccessOrElseSafeScriptWrappedValue?: string;
  };
  program?: string;
  globalName?: string;
}

function unwrapped(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/** Normalises a raw attestation challenge into the shape the minter needs. */
export function readChallenge(raw: RawChallenge | undefined): BotguardChallenge {
  const interpreterUrl = unwrapped(
    raw?.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue,
  );
  const interpreterScript = unwrapped(
    raw?.interpreterJavascript
      ?.privateDoNotAccessOrElseSafeScriptWrappedValue,
  );
  const program = unwrapped(raw?.program);
  const globalName = unwrapped(raw?.globalName);
  if (!program || !globalName || !(interpreterUrl || interpreterScript)) {
    throw new Error("BotGuard challenge is missing");
  }
  return {
    program,
    globalName,
    ...(interpreterUrl ? { interpreterUrl } : {}),
    ...(interpreterScript ? { interpreterScript } : {}),
  };
}

async function loadInterpreter(challenge: BotguardChallenge): Promise<string> {
  if (challenge.interpreterScript) return challenge.interpreterScript;
  const url = challenge.interpreterUrl ?? "";
  const absolute = url.startsWith("//") ? "https:" + url : url;
  // The interpreter lives on Google's hosts, which this youtube.com page cannot fetch
  // itself; the Rust side downloads it after checking the host.
  return await callBackend<string>("potoken:interpreter", absolute);
}

function toWebsafe(token: string): string {
  return token.replace(/\+/g, "-").replace(/\//g, "_");
}

/** Builds a minter from a fresh challenge and an integrity-token exchange. */
export async function createMinter(
  challenge: BotguardChallenge,
  exchangeForToken: (botguardResponse: string) => Promise<IntegrityToken>,
): Promise<MinterEntry> {
  new Function(await loadInterpreter(challenge))();
  const botguard = await BotGuardClient.create({
    program: challenge.program,
    globalName: challenge.globalName,
    globalObject: globalThis,
  });
  const signals: Parameters<typeof WebPoMinter.create>[1] = [];
  const snapshot = await botguard.snapshot({ webPoSignalOutput: signals });
  const { token, ttlSeconds } = await exchangeForToken(snapshot);
  const minter = await WebPoMinter.create(
    { integrityToken: toWebsafe(token) },
    signals,
  );
  const lifetimeMs =
    ttlSeconds && ttlSeconds > 0 ? ttlSeconds * 1000 : DEFAULT_TTL_MS;
  return {
    minter,
    expiresAt: Date.now() + Math.max(lifetimeMs - REFRESH_MARGIN_MS, MINIMUM_LIFETIME_MS),
  };
}

/**
 * Caches one minter until it nears expiry; concurrent callers share the
 * creation in flight, and `reset` forces a rebuild after a failure.
 */
export function cachedMinter(create: () => Promise<MinterEntry>): {
  get: () => Promise<MinterEntry>;
  reset: () => void;
} {
  let current: MinterEntry | null = null;
  let building: Promise<MinterEntry> | null = null;
  return {
    get: () => {
      if (current && Date.now() < current.expiresAt) {
        return Promise.resolve(current);
      }
      building ??= create()
        .then((entry) => {
          current = entry;
          return entry;
        })
        .finally(() => {
          building = null;
        });
      return building;
    },
    reset: () => {
      current = null;
    },
  };
}