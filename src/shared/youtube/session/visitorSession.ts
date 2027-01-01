import { createVisitorDataStore } from "@air/ytmusic";

const TAG = "[VisitorSession]";

const store = createVisitorDataStore({
  userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
  log: (message, error) => {
    const text = `${TAG} ${message}`;
    if (error) console.warn(text, error);
    else console.info(text);
  },
});

export function getClientVisitorData(): Promise<string> {
  return store.get();
}

export function resetClientVisitorData(): void {
  store.reset();
}

/** Warms the visitor data up in the background on app launch. */
export function initClientVisitorSession(): void {
  void store.get().catch(() => undefined);
}
