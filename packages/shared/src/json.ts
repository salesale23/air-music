/**
 * Defensive readers for the loosely-typed JSON both catalogs return.
 * Nothing here throws: a missing or mistyped node reads as empty.
 */

type JsonMap = Record<string, unknown>;

export type JsonRecord = JsonMap;

export const asRecord = (value: unknown): JsonMap | undefined => {
  if (Array.isArray(value) || typeof value !== "object" || value === null) {
    return undefined;
  }
  return value as JsonMap;
};

export const isRecord = (value: unknown): value is JsonMap =>
  asRecord(value) !== undefined;

export const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

export const stringValue = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

export const trimmedString = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

export const numberValue = (value: unknown): number | undefined =>
  typeof value === "number" ? value : undefined;

/** Walks a nested path of records, e.g. recordAt(body, "a", "b"). */
export const recordAt = (
  value: unknown,
  ...path: string[]
): JsonMap | undefined => {
  let node: JsonMap | undefined = asRecord(value);
  for (const segment of path) {
    if (!node) return undefined;
    node = asRecord(node[segment]);
  }
  return node;
};

/**
 * Depth-first search for the first record stored under `key`.
 * A record's own child wins over deeper matches in earlier siblings.
 */
export const findFirst = (value: unknown, key: string): JsonMap | undefined => {
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findFirst(item, key);
      if (hit) return hit;
    }
    return undefined;
  }
  const rec = asRecord(value);
  if (!rec) return undefined;
  const own = asRecord(rec[key]);
  if (own) return own;
  for (const child of Object.values(rec)) {
    const match = findFirst(child, key);
    if (match) return match;
  }
  return undefined;
};

/** Visits every record depth-first; returning true from `visit` prunes that subtree. */
export const walkRecords = (
  value: unknown,
  visit: (rec: JsonMap) => boolean,
): void => {
  if (Array.isArray(value)) {
    for (const item of value) walkRecords(item, visit);
    return;
  }
  const rec = asRecord(value);
  if (!rec) return;
  if (visit(rec)) return;
  for (const child of Object.values(rec)) walkRecords(child, visit);
};

/** Collects every value stored under `key`, in document order. */
export const collectByKey = (
  value: unknown,
  key: string,
  out: unknown[] = [],
): unknown[] => {
  if (Array.isArray(value)) {
    for (const item of value) collectByKey(item, key, out);
    return out;
  }
  const rec = asRecord(value);
  if (!rec) return out;
  for (const [field, child] of Object.entries(rec)) {
    if (field === key) out.push(child);
    collectByKey(child, key, out);
  }
  return out;
};

export const parseJsonSafe = (raw: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return undefined;
  }
};
