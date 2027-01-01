export type ChallengeOp =
  | { op: "xor"; mask: number[] }
  | { op: "add"; delta: number }
  | { op: "rotl"; bits: number }
  | { op: "rev" }
  | { op: "swap"; i: number; j: number };

export interface EdgeChallengePayload {
  seed: string;
  rounds: number;
  ops: ChallengeOp[];
  payload: string;
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function base64ToBytes(encoded: string): number[] {
  return Array.from(atob(encoded), (char) => char.charCodeAt(0));
}

/** reverses one obfuscation step, so steps are undone from the last to the first */
function undoStep(buf: number[], step: ChallengeOp): void {
  switch (step.op) {
    case "xor": {
      const { mask } = step;
      for (let i = 0; i < buf.length; i += 1) {
        buf[i] = (buf[i]! ^ mask[i % mask.length]!) & 0xff;
      }
      return;
    }
    case "add": {
      const { delta } = step;
      for (let i = 0; i < buf.length; i += 1) {
        buf[i] = (buf[i]! - delta + 256) & 0xff;
      }
      return;
    }
    case "rotl": {
      const { bits } = step;
      for (let i = 0; i < buf.length; i += 1) {
        const byte = buf[i]!;
        buf[i] = ((byte >>> bits) | (byte << (8 - bits))) & 0xff;
      }
      return;
    }
    case "rev":
      buf.reverse();
      return;
    case "swap": {
      const { i, j } = step;
      const held = buf[i]!;
      buf[i] = buf[j]!;
      buf[j] = held;
      return;
    }
  }
}

async function deriveState(
  seed: string,
  rounds: number,
): Promise<Uint8Array<ArrayBuffer>> {
  let state: Uint8Array<ArrayBuffer> = hexToBytes(seed);
  for (let round = 0; round < rounds; round += 1) {
    state = new Uint8Array(await crypto.subtle.digest("SHA-256", state));
  }
  return state;
}

export async function solveEdgeChallenge(
  c: EdgeChallengePayload,
): Promise<string> {
  const state = await deriveState(c.seed, c.rounds);
  const bytes = base64ToBytes(c.payload);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = (bytes[i]! ^ state[i % state.length]!) & 0xff;
  }
  for (let index = c.ops.length - 1; index >= 0; index -= 1) {
    undoStep(bytes, c.ops[index]!);
  }
  return new TextDecoder().decode(Uint8Array.from(bytes));
}
