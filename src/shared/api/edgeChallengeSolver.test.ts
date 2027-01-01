import { it, expect, describe } from "vitest";
import { solveEdgeChallenge as solve } from "./edgeChallengeSolver";

const KEY = "air_edge_key_test_123456";
const SEED = "00112233445566778899aabbccddeeff";
const ROUNDS = 5;
const HASH = "SHA-256";
const OP_ADD = "add";
const OP_REV = "rev";
const OP_XOR = "xor";

const SUITE = "solveEdgeChallenge";
const T_SOLVE = "solves a variative challenge payload using WebCrypto SHA-256";

describe(SUITE, () => {
  it(T_SOLVE, async () => {
    // Derive the expected challenge locally with WebCrypto
    let digest = new Uint8Array(16);
    for (let i = 0; i < 16; i += 1) {
      digest[i] = parseInt(SEED.slice(i * 2, i * 2 + 2), 16);
    }
    for (let r = 0; r < ROUNDS; r += 1) {
      digest = new Uint8Array(await crypto.subtle.digest(HASH, digest));
    }

    const work = [...new TextEncoder().encode(KEY)];
    // ops in order: increment 7, reverse, then xor [3, 5]
    for (let i = 0; i < work.length; i += 1) work[i] = (work[i]! + 7) & 0xff;
    work.reverse();
    for (let i = 0; i < work.length; i += 1) {
      work[i] = (work[i]! ^ [3, 5][i % 2]!) & 0xff;
    }
    for (let i = 0; i < work.length; i += 1) {
      work[i] = (work[i]! ^ digest[i % digest.length]!) & 0xff;
    }

    const payload = btoa(String.fromCharCode(...work));
    const result = await solve({
      seed: SEED,
      rounds: ROUNDS,
      ops: [
        { op: OP_ADD, delta: 7 },
        { op: OP_REV },
        { op: OP_XOR, mask: [3, 5] },
      ],
      payload,
    });
    expect(result).toBe(KEY);
  });
});
