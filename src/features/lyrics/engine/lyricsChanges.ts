export interface LyricsChanges {
  ids: string[];
  now: string;
  reset: boolean;
}

export interface LyricsChangeDeps {
  fetchChanges(since: string): Promise<LyricsChanges>;
  markStale(ids: string[]): Promise<void>;
  markAllStale(): Promise<void>;
  forgetMemory(ids: string[]): void;
  forgetAllMemory(): void;
  refreshCurrent(ids: ReadonlySet<string> | null): void;
  readCursor(): string | null;
  writeCursor(value: string): void;
  now(): number;
}

// Epoch and overlap tokens for the change cursor window.
const EPOCH_MS = 0;
const SECOND_MS = 1000;
const MINUTE_SECONDS = 60;

export const FIRST_SINCE = new Date(EPOCH_MS).toISOString();
export const CURSOR_OVERLAP_MS = MINUTE_SECONDS * SECOND_MS;

async function applyReset(deps: LyricsChangeDeps): Promise<void> {
  await deps.markAllStale();
  deps.forgetAllMemory();
  deps.refreshCurrent(null);
}

async function applyIncremental(
  deps: LyricsChangeDeps,
  ids: string[],
): Promise<void> {
  await deps.markStale(ids);
  deps.forgetMemory(ids);
  deps.refreshCurrent(new Set(ids));
}

function nextCursorTimestamp(
  answer: LyricsChanges,
  deps: LyricsChangeDeps,
): number {
  const parsed = Date.parse(answer.now);
  return Number.isNaN(parsed) ? deps.now() : parsed;
}

export async function syncLyricsChanges(deps: LyricsChangeDeps): Promise<void> {
  const since = deps.readCursor() ?? FIRST_SINCE;
  const answer = await deps.fetchChanges(since);

  if (answer.reset) {
    await applyReset(deps);
  } else if (answer.ids.length > 0) {
    await applyIncremental(deps, answer.ids);
  }

  const served = nextCursorTimestamp(answer, deps);
  const overlapStart = served - CURSOR_OVERLAP_MS;
  deps.writeCursor(new Date(overlapStart).toISOString());
}
