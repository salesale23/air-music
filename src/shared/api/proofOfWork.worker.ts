import {
  PowTimeoutError,
  solvePowChallenge,
  type PowChallenge,
} from "./proofOfWork";

async function answer(challenge: PowChallenge) {
  try {
    return { ok: true as const, solution: await solvePowChallenge(challenge) };
  } catch (error) {
    return {
      ok: false as const,
      timeout: error instanceof PowTimeoutError,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

self.onmessage = async (event: MessageEvent<PowChallenge>) => {
  self.postMessage(await answer(event.data));
};
