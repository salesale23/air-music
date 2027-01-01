import type { ApiRoute } from "@/shared/contracts";
import { request } from "./http/request";
import { buildRouteParts, type RouteAnswer, type RouteArgs } from "./route";

export interface CallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  allowRefresh?: boolean;
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  onResponse?: (res: Response) => void;
}

/** builds the request of a route key and sends it with the caller's options */
async function send<R extends ApiRoute>(
  route: R,
  input: RouteArgs<R, [options?: CallOptions]>[0],
  options: CallOptions | undefined,
): Promise<RouteAnswer<R>> {
  const parts = buildRouteParts(route, input);
  const answer = await request({ ...parts, ...options });
  return answer as RouteAnswer<R>;
}

export async function call<R extends ApiRoute>(
  route: R,
  ...args: RouteArgs<R, [options?: CallOptions]>
): Promise<RouteAnswer<R>> {
  const [input, options] = args;
  return send(route, input, options);
}
