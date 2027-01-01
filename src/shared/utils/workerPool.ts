/** Runs `task` over `items` with at most `concurrency` in flight; stops handing out work after the first failure. */
export async function runWorkerPool<T>(
  items: readonly T[],
  concurrency: number,
  task: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let nextIndex = 0;
  let stopped = false;
  const drain = async (): Promise<void> => {
    while (!stopped && nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      await task(items[index]!, index);
    }
  };
  const lanes = Array.from({ length: Math.min(concurrency, items.length) }, () =>
    drain().catch((error: unknown) => {
      stopped = true;
      throw error;
    }),
  );
  await Promise.all(lanes);
}