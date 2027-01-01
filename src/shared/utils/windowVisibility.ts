type VisibilityListener = (visible: boolean) => void;

const visibilityState = {
  visible: true,
  subscribed: false,
  listeners: new Set<VisibilityListener>(),
};

export function applyWindowVisibility(next: boolean): void {
  if (next === visibilityState.visible) return;
  visibilityState.visible = next;
  for (const listener of visibilityState.listeners) listener(visibilityState.visible);
}

function ensureSubscribed(): void {
  if (visibilityState.subscribed || typeof window === "undefined") return;
  visibilityState.subscribed = true;
  window.airElectron?.onWindowStateChange?.((state) => {
    applyWindowVisibility(state.isVisible !== false);
  });
}

export function isWindowVisible(): boolean {
  ensureSubscribed();
  return visibilityState.visible;
}

export function onWindowVisibilityChange(listener: VisibilityListener): () => void {
  ensureSubscribed();
  visibilityState.listeners.add(listener);
  return () => {
    visibilityState.listeners.delete(listener);
  };
}