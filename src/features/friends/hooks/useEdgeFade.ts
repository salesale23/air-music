import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";

const FADE_DISTANCE = 28;
const EDGE_TOLERANCE = 2;
const MASK_LAYER =
  "linear-gradient(to bottom, transparent 0px, black var(--fade-t), black calc(100% - var(--fade-b)), transparent 100%)";
const MASK_EASE = "--fade-t 220ms ease, --fade-b 220ms ease";

interface EdgeFlags {
  top: boolean;
  bottom: boolean;
}

const NO_EDGES: EdgeFlags = { top: false, bottom: false };

/** reports which ends of a scroll box overflow, with a little tolerance for rounding and borders */
function measureEdges(node: HTMLElement): EdgeFlags {
  const scrolled = node.scrollTop;
  const viewport = node.clientHeight;
  const total = node.scrollHeight;
  if (total <= viewport + 1) return NO_EDGES;
  return {
    top: scrolled > EDGE_TOLERANCE,
    bottom: total - scrolled - viewport > EDGE_TOLERANCE,
  };
}

export function useEdgeFade() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [flags, setFlags] = useState<EdgeFlags>(NO_EDGES);

  const sync = useCallback(() => {
    const node = scrollRef.current;
    if (!node) return;
    const measured = measureEdges(node);
    setFlags((prev) =>
      prev.top !== measured.top || prev.bottom !== measured.bottom
        ? measured
        : prev,
    );
  }, []);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    if (typeof ResizeObserver === "undefined") return;
    sync();
    const watcher = new ResizeObserver(sync);
    watcher.observe(node);
    const inner = node.firstElementChild;
    if (inner) watcher.observe(inner);
    return () => watcher.disconnect();
  }, [sync]);

  const fadeStyle = useMemo(() => {
    const topStop = flags.top ? `${FADE_DISTANCE}px` : "0px";
    const bottomStop = flags.bottom ? `${FADE_DISTANCE}px` : "0px";
    const style = {
      maskImage: MASK_LAYER,
      WebkitMaskImage: MASK_LAYER,
      "--fade-t": topStop,
      "--fade-b": bottomStop,
      transition: MASK_EASE,
    };
    return style as CSSProperties;
  }, [flags.top, flags.bottom]);

  return { ref: scrollRef, style: fadeStyle, onScroll: sync };
}
