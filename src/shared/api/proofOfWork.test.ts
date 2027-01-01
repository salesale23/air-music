import * as pow from "./proofOfWork";
import type { PowChallenge as Challenge } from "./proofOfWork";
import { argon2id as derive } from "hash-wasm";
import { it, expect, describe } from "vitest";

const HASH = "9590934b4f561101282723d04ea3988e94720ff5fdbe6a6dfeb94f34d6b1dbc9";
const SALT_TEXT = "0123456789abcdef";
const MODE = "required";
const ALGO = "argon2id-v1";
const TOKEN = "test-token";
const SALT = "MDEyMzQ1Njc4OWFiY2RlZg";
const SEED = "token:42";
const HEX = "hex";
const BIN = "binary";
const LIFETIME = 60_000;
const RUSH = 2_000;

const saltBytes = () => new TextEncoder().encode(SALT_TEXT);

function makeChallenge(overrides: Partial<Challenge> = {}): Challenge {
  return {
    mode: MODE,
    algorithm: ALGO,
    token: TOKEN,
    salt: SALT,
    difficulty: 3,
    memoryKiB: 1024,
    iterations: 1,
    parallelism: 1,
    hashLength: 32,
    expiresAt: new Date(Date.now() + LIFETIME).toISOString(),
    ...overrides,
  };
}

const SUITE = "proof of work solver";
const T_HASH = "hashes exactly like the api's native argon2";
const T_NONCE = "finds a nonce whose hash has enough leading zero bits";
const T_TIMEOUT =
  "gives up a few seconds before the challenge expires, so a new one can be fetched";

describe(SUITE, () => {
  it(T_HASH, async () => {
    const digest = await derive({
      password: SEED,
      salt: saltBytes(),
      parallelism: 1,
      iterations: 1,
      memorySize: 1024,
      hashLength: 32,
      outputType: HEX,
    });
    expect(digest).toBe(HASH);
  });

  it(T_NONCE, async () => {
    const task = makeChallenge();
    const answer = await pow.solvePowChallenge(task);
    const hash = await derive({
      password: `${task.token}:${answer.nonce}`,
      salt: saltBytes(),
      parallelism: 1,
      iterations: 1,
      memorySize: 1024,
      hashLength: 32,
      outputType: BIN,
    });
    expect(answer.token).toBe(task.token);
    expect(pow.leadingZeroBits(hash)).toBeGreaterThanOrEqual(3);
  });

  it(T_TIMEOUT, async () => {
    const started = Date.now();
    const expiring = makeChallenge({
      difficulty: 30,
      expiresAt: new Date(Date.now() + RUSH).toISOString(),
    });
    await expect(pow.solvePowChallenge(expiring)).rejects.toBeInstanceOf(
      pow.PowTimeoutError,
    );
    expect(Date.now() - started).toBeLessThan(RUSH);
  });
});
