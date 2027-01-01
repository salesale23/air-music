import { ApiError } from "../apiError";
import { call } from "../call";
import {
  isHumanCheckMode,
  runHumanCheck,
  type HumanCheckAction,
} from "../humanCheck";
import {
  PowTimeoutError,
  SUPPORTED_POW_ALGORITHM,
  type PowChallenge,
  type PowSolution,
} from "../proofOfWork";
import { solvePow } from "../proofOfWorkRunner";

const RETRYABLE_POW_CODES = new Set(["POW_EXPIRED", "POW_REUSED"]);

export interface AuthProof {
  pow?: PowSolution;
  turnstile?: string;
  edge?: boolean;
}

/** The proof fields of a login, register or reset request body. */
export function proofBody(proof: AuthProof) {
  return { pow: proof.pow, turnstile: proof.turnstile };
}

/** The edge cookie cloudflare set during the check rides along. */
export function proofCredentials(
  proof: AuthProof,
): RequestCredentials | undefined {
  return proof.edge ? "include" : undefined;
}

function neverReachedServer(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return error instanceof ApiError && error.status === 0;
}
/** runs the turnstile page when the challenge asks for it (or only needs the edge cookie) */
async function solveTurnstile(
  challenge: PowChallenge,
  purpose: HumanCheckAction,
): Promise<string | undefined> {
  const asked = challenge.turnstile?.mode;
  const mode = isHumanCheckMode(asked) ? asked : "off";
  if (mode === "off" && !challenge.turnstile?.edge) return undefined;
  return runHumanCheck(purpose, mode === "off" ? "optional" : mode);
}

/** the challenge for this action, or null from an api that has no challenge route */
async function challengeFor(
  purpose: HumanCheckAction,
  email: string,
): Promise<PowChallenge | null> {
  try {
    return await call(
      "POST /v1/auth/challenge",
      { body: { purpose, email } },
      { allowRefresh: false },
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function startPow(challenge: PowChallenge): Promise<PowSolution> | undefined {
  const workable =
    challenge.mode !== "off" && challenge.algorithm === SUPPORTED_POW_ALGORITHM;
  return workable ? solvePow(challenge) : undefined;
}

async function authProofFor(
  purpose: HumanCheckAction,
  email: string,
): Promise<AuthProof> {
  const challenge = await challengeFor(purpose, email);
  // an api without the challenge route takes the plain body
  if (!challenge) return {};
  const work = startPow(challenge);
  void work?.catch(() => undefined);
  const turnstile = await solveTurnstile(challenge, purpose);
  return {
    pow: await work,
    turnstile,
    edge: challenge.turnstile?.edge === true,
  };
}

function canRetry(error: unknown, proof: AuthProof | undefined): boolean {
  if (error instanceof PowTimeoutError) return true;
  if (
    error instanceof ApiError &&
    error.code &&
    RETRYABLE_POW_CODES.has(error.code)
  ) {
    return true;
  }
  return proof?.edge === true && neverReachedServer(error);
}

/** Runs a login, register or reset request with a fresh proof, once more if it went stale. */
export async function withAuthProof<T>(
  purpose: HumanCheckAction,
  email: string,
  send: (proof: AuthProof) => Promise<T>,
): Promise<T> {
  let proof: AuthProof | undefined;
  try {
    proof = await authProofFor(purpose, email);
    return await send(proof);
  } catch (error) {
    if (!canRetry(error, proof)) throw error;
    return send(await authProofFor(purpose, email));
  }
}
