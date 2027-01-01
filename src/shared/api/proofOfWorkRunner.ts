import PowWorker from "./proofOfWork.worker?worker&inline";
import {
  PowTimeoutError,
  solvePowChallenge,
  type PowChallenge,
  type PowSolution,
} from "./proofOfWork";

type WorkerReply =
  | { ok: true; solution: PowSolution }
  | { ok: false; timeout?: boolean; message: string };

class WorkerUnavailable extends Error {}

function unwrapReply(reply: WorkerReply): PowSolution {
  if (reply.ok) return reply.solution;
  throw reply.timeout ? new PowTimeoutError() : new Error(reply.message);
}

function solveInWorker(challenge: PowChallenge): Promise<PowSolution> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new PowWorker();
    } catch (error) {
      reject(new WorkerUnavailable(String(error)));
      return;
    }
    const settle = (finish: () => void) => {
      worker.terminate();
      finish();
    };
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      settle(() => {
        try {
          resolve(unwrapReply(event.data));
        } catch (error) {
          reject(error);
        }
      });
    };
    worker.onerror = (event) => {
      settle(() => {
        reject(new WorkerUnavailable(event.message || "worker failed"));
      });
    };
    worker.postMessage(challenge);
  });
}

export async function solvePow(challenge: PowChallenge): Promise<PowSolution> {
  try {
    return await solveInWorker(challenge);
  } catch (error) {
    if (error instanceof WorkerUnavailable) return solvePowChallenge(challenge);
    throw error;
  }
}
