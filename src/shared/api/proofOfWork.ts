import { argon2id } from "hash-wasm";

export interface PowChallenge {
  mode: "off" | "optional" | "required";
  algorithm: string;
  token: string;
  salt: string;
  difficulty: number;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  hashLength: number;
  expiresAt: string;
  turnstile?: {
    mode: "off" | "optional" | "required";
    siteKey?: string;
    edge?: boolean;
  };
}

export interface PowSolution {
  token: string;
  nonce: string;
}

export const SUPPORTED_POW_ALGORITHM = "argon2id-v1";
const MAX_EXTRA_BITS = 6;
const FALLBACK_BUDGET_MS = 55_000;
const SAFETY_MARGIN_MS = 3_000;
const MAX_CHALLENGE_MS = 10 * 60_000;
const MIN_BUDGET_MS = 1_000;
const MAX_TRIES_BITS = 30;

export class PowTimeoutError extends Error {
  constructor() {
    super("The sign-in check took too long, try again.");
    this.name = "PowTimeoutError";
  }
}

function solveDeadline(expiresAt: string, startedAt: number): number {
  const remaining = Date.parse(expiresAt) - startedAt;
  const withinWindow =
    Number.isFinite(remaining) &&
    remaining > 0 &&
    remaining <= MAX_CHALLENGE_MS;
  const budget = withinWindow ? remaining : FALLBACK_BUDGET_MS;
  return startedAt + Math.max(MIN_BUDGET_MS, budget - SAFETY_MARGIN_MS);
}

export function leadingZeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (const byte of bytes) {
    if (byte !== 0) return bits + Math.clz32(byte) - 24;
    bits += 8;
  }
  return bits;
}

function decodeBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (base64.length % 4)) % 4;
  const binary = atob(base64 + "=".repeat(padding));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function hashAttempt(challenge: PowChallenge, salt: Uint8Array, nonce: number) {
  return argon2id({
    password: `${challenge.token}:${nonce}`,
    salt,
    parallelism: challenge.parallelism,
    iterations: challenge.iterations,
    memorySize: challenge.memoryKiB,
    hashLength: challenge.hashLength,
    outputType: "binary",
  });
}

export async function solvePowChallenge(
  challenge: PowChallenge,
  signal?: AbortSignal,
): Promise<PowSolution> {
  const salt = decodeBase64Url(challenge.salt);
  const deadline = solveDeadline(challenge.expiresAt, Date.now());
  const maxTries =
    2 ** Math.min(challenge.difficulty + MAX_EXTRA_BITS, MAX_TRIES_BITS);
  for (let nonce = 0; nonce < maxTries; nonce += 1) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (Date.now() >= deadline) break;
    const hash = await hashAttempt(challenge, salt, nonce);
    if (leadingZeroBits(hash) >= challenge.difficulty) {
      return { token: challenge.token, nonce: String(nonce) };
    }
  }
  throw new PowTimeoutError();
}
