import { executeRequest, type RequestInput } from "./executeRequest";

const pendingGets = new Map<string, Promise<unknown>>();

/** plain reads can share one network call; anything with its own signal, callback or headers cannot */
function canShare(input: RequestInput): boolean {
  if (input.method !== "GET") return false;
  return !input.signal && !input.onResponse && !input.headers;
}

function shareKey(input: RequestInput): string {
  return `${input.path}::${input.allowRefresh !== false}`;
}

export function request(input: RequestInput): Promise<unknown> {
  if (!canShare(input)) return executeRequest(input);
  const key = shareKey(input);
  const running = pendingGets.get(key);
  if (running) return running;
  const shared = executeRequest(input).finally(() => {
    pendingGets.delete(key);
  });
  pendingGets.set(key, shared);
  return shared;
}
