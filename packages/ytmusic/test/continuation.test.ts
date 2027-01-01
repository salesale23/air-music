import { it, expect, describe } from "vitest";
import { extractInnertubeContinuationToken as extractToken } from "../src/catalog/continuation";

const PADDED = " a ";
const A = "a";
const B = "b";
const SUITE = "youtube continuation";
const T_FINDS = "finds continuation tokens in several shapes";

describe(SUITE, () => {
  it(T_FINDS, () => {
    const command = { token: PADDED };
    const endpoint = { continuationCommand: command };
    const item = {
      continuationItemRenderer: { continuationEndpoint: endpoint },
    };
    expect(extractToken({ contents: [item] })).toBe(A);
    const next = { x: { nextContinuationData: { continuation: B } } };
    expect(extractToken(next)).toBe(B);
    expect(extractToken({})).toBeUndefined();
  });
});
