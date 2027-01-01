/**
 * Defensive readers for loosely-typed JSON payloads.
 * Nothing here throws: a bad node reads as empty.
 */

export type JsonRecord = Record<string, unknown>;

export function asRecord(value: unknown): JsonRecord | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as JsonRecord;
}

export function isRecord(value: unknown): value is JsonRecord {
  return asRecord(value) !== undefined;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function trimmedString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function numberValue(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

export function recordAt(value: unknown, ...path: string[]): JsonRecord | undefined {
  let node: JsonRecord | undefined = asRecord(value);
  for (const segment of path) {
    if (!node) return undefined;
    node = asRecord(node[segment]);
  }
  return node;
}

export function findFirst(value: unknown, key: string): JsonRecord | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findFirst(item, key);
      if (hit) return hit;
    }
    return undefined;
  }
  const record = asRecord(value);
  if (!record) return undefined;
  const own = asRecord(record[key]);
  if (own) return own;
  for (const child of Object.values(record)) {
    const hit = findFirst(child, key);
    if (hit) return hit;
  }
  return undefined;
}

export function walkRecords(value: unknown, visit: (record: JsonRecord) => boolean): void {
  if (Array.isArray(value)) {
    for (const item of value) walkRecords(item, visit);
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  if (visit(record)) return;
  for (const child of Object.values(record)) walkRecords(child, visit);
}

export function collectByKey(value: unknown, key: string, out: unknown[] = []): unknown[] {
  if (Array.isArray(value)) {
    for (const entry of value) collectByKey(entry, key, out);
    return out;
  }
  const record = asRecord(value);
  if (!record) return out;
  for (const [name, entry] of Object.entries(record)) {
    if (name === key) out.push(entry);
    collectByKey(entry, key, out);
  }
  return out;
}

export function parseJsonSafe(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}