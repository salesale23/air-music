import { it, expect, describe } from "vitest";
import * as pool from "./workerPool";

const { runWorkerPool: runPool } = pool;

const BOOM = "boom";
const SUITE = "runWorkerPool";
const T_RUNS = "runs every item without exceeding the concurrency limit";
const T_STOPS = "stops taking new items after a task fails";

describe(SUITE, () => {
  it(T_RUNS, async () => {
    let active = 0;
    let high = 0;
    const seen: number[] = [];
    const expected = [1, 2, 3, 4, 5];
    await runPool(expected, 2, async (item, index) => {
      active += 1;
      high = Math.max(high, active);
      await new Promise((done) => setTimeout(done, 1));
      seen[index] = item;
      active -= 1;
    });
    expect(seen).toEqual(expected);
    expect(high).toBe(2);
  });

  it(T_STOPS, async () => {
    const begun: number[] = [];
    const run = runPool([1, 2, 3, 4], 1, async (item) => {
      begun.push(item);
      if (item === 2) throw new Error(BOOM);
    });
    await expect(run).rejects.toThrow(BOOM);
    expect(begun).toEqual([1, 2]);
  });
});
