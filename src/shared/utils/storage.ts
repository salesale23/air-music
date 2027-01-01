/**
 * Batched localStorage writes for zustand-persist.
 * Writes are held for a second (or flushed on unload) so rapid state churn
 * does not hammer synchronous storage; reads always see pending values.
 */

interface StringStorage {
  getItem(name: string): string | null;
  setItem(name: string, value: string): void;
  removeItem(name: string): void;
}

const pendingWrites = new Map<string, string>();

function hasLocalStorage(): boolean {
  return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

function flushPendingWrites(): void {
  if (!hasLocalStorage() || pendingWrites.size === 0) return;
  for (const [name, value] of pendingWrites) {
    try {
      localStorage.setItem(name, value);
    } catch {
      // quota errors are ignored; the value is dropped with the rest
    }
  }
  pendingWrites.clear();
}

if (typeof window !== "undefined") {
  setInterval(flushPendingWrites, 1000);
  window.addEventListener("beforeunload", flushPendingWrites);
}

export const debouncedStorage = {
  getItem(name: string): string | null {
    if (!hasLocalStorage()) return null;
    if (pendingWrites.has(name)) return pendingWrites.get(name)!;
    return localStorage.getItem(name);
  },
  setItem(name: string, value: string): void {
    if (typeof window === "undefined") return;
    pendingWrites.set(name, value);
  },
  removeItem(name: string): void {
    if (typeof window === "undefined") return;
    pendingWrites.delete(name);
    if (typeof localStorage !== "undefined") localStorage.removeItem(name);
  },
  flush: flushPendingWrites,
};

interface PersistedEnvelope<S> {
  state: S;
  version?: number;
}

interface FieldMemo {
  fields: Map<string, { value: unknown; json: string | undefined }>;
  version: number | undefined;
}

/**
 * zustand storage that serializes each state field separately and reuses the
 * JSON of unchanged fields, keeping large persisted states cheap to rewrite.
 */
export function createIncrementalJSONStorage<S>(storage: StringStorage = debouncedStorage) {
  const memos = new Map<string, FieldMemo>();

  const stateUnchanged = (name: string, state: Record<string, unknown>, version: number | undefined): boolean => {
    const memo = memos.get(name);
    if (!memo || memo.version !== version) return false;
    if (Object.keys(state).length !== memo.fields.size) return false;
    for (const key of Object.keys(state)) {
      const field = memo.fields.get(key);
      if (!field || !Object.is(field.value, state[key])) return false;
    }
    return true;
  };

  return {
    getItem(name: string): PersistedValue<S> {
      const raw = storage.getItem(name);
      return raw === null ? null : (JSON.parse(raw) as PersistedEnvelope<S>);
    },
    setItem(name: string, value: PersistedEnvelope<S>): void {
      const state = value.state as Record<string, unknown>;
      if (stateUnchanged(name, state, value.version)) return;

      const previousFields = memos.get(name)?.fields;
      const fields = new Map<string, { value: unknown; json: string | undefined }>();
      const parts: string[] = [];
      for (const key of Object.keys(state)) {
        const fieldValue = state[key];
        const previous = previousFields?.get(key);
        const json = previous && Object.is(previous.value, fieldValue) ? previous.json : JSON.stringify(fieldValue);
        fields.set(key, { value: fieldValue, json });
        if (json !== undefined) parts.push(`${JSON.stringify(key)}:${json}`);
      }
      memos.set(name, { fields, version: value.version });
      const versionText = value.version === undefined ? "" : `,"version":${JSON.stringify(value.version)}`;
      storage.setItem(name, `{"state":{${parts.join(",")}}${versionText}}`);
    },
    removeItem(name: string): void {
      memos.delete(name);
      storage.removeItem(name);
    },
  };
}

type PersistedValue<S> = PersistedEnvelope<S> | null;