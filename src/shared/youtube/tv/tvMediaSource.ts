export interface MediaSourceFeed {
  url: string;
  append: (chunk: Uint8Array<ArrayBuffer>) => void;
  end: () => void;
  fail: () => void;
  overflowed: () => boolean;
  dispose: () => void;
}

const QUOTA_RETRY_MS = 2000;

export function canFeedMediaSource(mimeType: string): boolean {
  if (typeof MediaSource === "undefined") return false;
  return MediaSource.isTypeSupported(mimeType);
}

function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "QuotaExceededError";
}

export function createMediaSourceFeed(
  mimeType: string,
  durationSeconds: number,
): MediaSourceFeed {
  const source = new MediaSource();
  const objectUrl = URL.createObjectURL(source);
  const pending: Uint8Array<ArrayBuffer>[] = [];
  const state = {
    target: null as SourceBuffer | null,
    ending: false,
    complete: false,
    stopped: false,
    overflow: false,
    retryTimer: null as ReturnType<typeof setTimeout> | null,
  };

  const endStream = () => {
    const open = source.readyState === "open";
    if (state.complete || state.stopped || !open) return;
    try {
      source.endOfStream();
      state.complete = true;
    } catch {
      state.complete = false;
    }
  };

  const pump = () => {
    const target = state.target;
    if (!target || target.updating || state.stopped || state.retryTimer) return;
    const chunk = pending.shift();
    if (!chunk) {
      if (state.ending) endStream();
      return;
    }
    try {
      target.appendBuffer(chunk);
    } catch (error) {
      pending.unshift(chunk);
      if (!isQuotaError(error)) return;
      state.overflow = true;
      state.retryTimer = setTimeout(() => {
        state.retryTimer = null;
        pump();
      }, QUOTA_RETRY_MS);
    }
  };

  source.addEventListener(
    "sourceopen",
    () => {
      const target = source.addSourceBuffer(mimeType);
      state.target = target;
      if (durationSeconds > 0) source.duration = durationSeconds;
      target.addEventListener("updateend", pump);
      pump();
    },
    { once: true },
  );

  const halt = () => {
    state.stopped = true;
    pending.length = 0;
    if (state.retryTimer) clearTimeout(state.retryTimer);
    state.retryTimer = null;
  };

  return {
    url: objectUrl,
    append(chunk) {
      pending.push(chunk);
      pump();
    },
    end() {
      state.ending = true;
      pump();
    },
    fail() {
      if (source.readyState === "open" && !state.complete) {
        try {
          source.endOfStream("network");
        } catch {
          state.complete = false;
        }
      }
      halt();
    },
    overflowed: () => state.overflow,
    dispose() {
      halt();
      URL.revokeObjectURL(objectUrl);
    },
  };
}
