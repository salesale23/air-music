type SignOutTask = () => Promise<unknown> | unknown;

const tasks = new Set<SignOutTask>();

export function registerSignOutTask(task: SignOutTask): () => void {
  tasks.add(task);
  return () => {
    tasks.delete(task);
  };
}

/** a promise that settles after the given time, plus a way to cancel its timer */
function timeLimit(ms: number): { done: Promise<void>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return { done, cancel: () => clearTimeout(timer) };
}

export async function runSignOutTasks(timeoutMs: number): Promise<void> {
  const limit = timeLimit(timeoutMs);
  const work = Promise.allSettled(
    Array.from(tasks, (task) => Promise.resolve().then(task)),
  );
  try {
    await Promise.race([work, limit.done]);
  } finally {
    limit.cancel();
  }
}
