import type {
  ApiBody,
  ApiParams,
  ApiQuery,
  ApiRoute,
  ApiRoutes,
} from "@/shared/contracts";

type Empty = Record<never, never>;

type IsOptional<V> = Empty extends V
  ? true
  : null extends V
    ? true
    : undefined extends V
      ? true
      : false;

type Slot<K extends string, V> = [V] extends [never]
  ? { [P in K]?: never }
  : IsOptional<V> extends true
    ? { [P in K]?: V }
    : { [P in K]: V };

export type RouteInput<R extends ApiRoute> = Slot<"params", ApiParams<R>> &
  Slot<"query", ApiQuery<R>> &
  Slot<"body", ApiBody<R>>;

export type RouteArgs<R extends ApiRoute, Rest extends unknown[] = []> =
  Empty extends RouteInput<R>
    ? [input?: RouteInput<R>, ...rest: Rest]
    : [input: RouteInput<R>, ...rest: Rest];

type Responses<R extends ApiRoute> = ApiRoutes[R]["responses"];

type SuccessStatus = 200 | 201 | 202 | 204;

type SuccessKeys<R extends ApiRoute> = Extract<
  keyof Responses<R>,
  SuccessStatus
>;

type SuccessAnswer<R extends ApiRoute> = {
  [S in SuccessKeys<R>]: S extends 204 ? undefined : Responses<R>[S];
}[SuccessKeys<R>];

export type RouteAnswer<R extends ApiRoute> = number extends keyof Responses<R>
  ? unknown
  : SuccessAnswer<R>;

export interface BuiltRoute {
  method: string;
  path: string;
  body?: string;
}

export interface RouteParts {
  params?: object | null;
  query?: object | null;
  body?: unknown;
}

function fillParams(template: string, params: object): string {
  const lookup = new Map<string, unknown>(Object.entries(params));
  return template.replace(/:([A-Za-z]+)/g, (_, name: string) => {
    const value = lookup.get(name);
    const usable = typeof value === "string" || typeof value === "number";
    if (!usable) {
      throw new Error(`missing route param ${name} in ${template}`);
    }
    return encodeURIComponent(String(value));
  });
}

function queryString(query: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    search.append(key, String(value));
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}

function encodeBody(body: unknown): string | undefined {
  if (body === undefined || body === null) return undefined;
  return JSON.stringify(body);
}

export function buildRoute<R extends ApiRoute>(
  route: R,
  ...args: RouteArgs<R>
): BuiltRoute;
export function buildRoute(route: string, input?: RouteParts): BuiltRoute {
  return buildRouteParts(route, input);
}

export function buildRouteParts(route: string, input?: RouteParts): BuiltRoute {
  const space = route.indexOf(" ");
  const method = route.slice(0, space);
  const template = route.slice(space + 1);
  const filled = fillParams(template, input?.params ?? {});
  const path = filled + queryString(input?.query ?? {});
  const body = encodeBody(input?.body);
  return body === undefined ? { method, path } : { method, path, body };
}
