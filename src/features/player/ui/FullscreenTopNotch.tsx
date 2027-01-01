import type { ReactNode } from "react";

interface FullscreenTopNotchProps {
  children: ReactNode;
}

// Floating pill that holds the lyric source controls and the sync offset.
// No overflow clipping so the dropdowns and popovers inside can hang below it.
const PILL_CLASS =
  "pointer-events-auto flex h-[36px] items-center gap-[2px] rounded-full border border-rd-outline-variant bg-rd-surface-container/85 px-[10px] text-rd-on-surface shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65)] backdrop-blur-xl";

export function FullscreenTopNotch({ children }: FullscreenTopNotchProps) {
  return <div className={PILL_CLASS}>{children}</div>;
}
