import * as react from "react";

const { useCallback, useEffect, useRef, useState } = react;
type StyleSheet = react.CSSProperties;

const EDGE_SLACK = 4;
const FADE_DEPTH = "28px";

const maskFor = (top: boolean, bottom: boolean): string => {
  const from = top ? `transparent 0, black ${FADE_DEPTH}` : "black 0";
  const to = bottom
    ? `black calc(100% - ${FADE_DEPTH}), transparent 100%`
    : "black 100%";
  return `linear-gradient(to bottom, ${from}, ${to})`;
};

type ScrollFadeModel<T extends HTMLElement> = {
  attach: (node: T | null) => void;
  style: StyleSheet;
  onScroll: () => void;
};

export type ScrollFade<T extends HTMLElement> = ScrollFadeModel<T>;

export const useScrollFade = <T extends HTMLElement>(): ScrollFade<T> => {
  const scrollerRef = useRef<T | null>(null);
  const [bounds, setBounds] = useState({ top: false, bottom: false });

  const refresh = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const { scrollTop, clientHeight, scrollHeight } = scroller;
    const top = scrollTop > EDGE_SLACK;
    const bottom = scrollTop + clientHeight < scrollHeight - EDGE_SLACK;
    setBounds((prev) =>
      prev.top === top && prev.bottom === bottom ? prev : { top, bottom },
    );
  }, []);

  const [scroller, setScroller] = useState<T | null>(null);
  const bind = useCallback((next: T | null) => {
    scrollerRef.current = next;
    setScroller(next);
  }, []);

  useEffect(() => {
    if (!scroller) return;
    const resizeWatch = new ResizeObserver(refresh);
    const watchKids = () =>
      Array.from(scroller.children).forEach((child) =>
        resizeWatch.observe(child),
      );
    const mutationWatch = new MutationObserver(() => {
      watchKids();
      refresh();
    });
    resizeWatch.observe(scroller);
    watchKids();
    mutationWatch.observe(scroller, { childList: true, subtree: true });
    return () => {
      resizeWatch.disconnect();
      mutationWatch.disconnect();
    };
  }, [scroller, refresh]);

  const mask =
    bounds.top || bounds.bottom
      ? maskFor(bounds.top, bounds.bottom)
      : undefined;
  const style = mask ? { maskImage: mask, WebkitMaskImage: mask } : {};
  return { attach: bind, onScroll: refresh, style };
};
