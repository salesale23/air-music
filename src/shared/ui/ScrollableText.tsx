import {
  useRef as useBox,
  useState as useS,
  useLayoutEffect as useLayoutEff,
  useCallback as useCb,
  useEffect as useEff,
  useMemo as useMemoVal,
  type CSSProperties as StyleMap,
} from "react";

export interface ScrollableTextProps {
  text: string;
  className?: string;
  style?: StyleMap;
  isParentHovered?: boolean;
  fadeColorClass?: string;
}

// the fade widths are registered custom properties (see globals.css), so the
// gradient stops animate; swapping whole gradients would snap
const EDGE_MASK =
  "linear-gradient(to right, transparent 0px, black var(--fade-l), black calc(100% - var(--fade-r)), transparent 100%)";
const FADE_EASE = "--fade-l 220ms ease, --fade-r 220ms ease";
const EDGE_ON = "14px";
const EDGE_OFF = "0px";
// how far past the overflow the text travels so the last letters clear the fade
const EXTRA_TRAVEL = 4;
const MIN_SCROLL_MS = 1000;
const MS_PER_PIXEL = 18;
const BACK_MS = 300;
const INNER_LABEL = "inline-block whitespace-nowrap";

/** scroll duration: long enough to read, longer the farther the text has to travel */
function scrollDuration(overflow: number): number {
  return Math.max(MIN_SCROLL_MS, overflow * MS_PER_PIXEL);
}

// scrolls horizontally on hover when text overflows container with adaptive alpha mask fading
export default function ScrollableText({
  text,
  className: extraClass = "",
  style,
  isParentHovered: parentHovered = false,
}: ScrollableTextProps) {
  const outerRef = useBox<HTMLSpanElement>(null);
  const innerRef = useBox<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useS(0);
  const [selfHovered, setSelfHovered] = useS(false);
  const [reachedEnd, setReachedEnd] = useS(false);

  const measure = useCb(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    setOverflow(Math.max(0, inner.scrollWidth - outer.clientWidth));
  }, []);

  useLayoutEff(() => {
    measure();
  }, [text, measure]);

  useEff(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const hovered = parentHovered || selfHovered;

  useEff(() => {
    if (!hovered) setReachedEnd(false);
  }, [hovered]);

  const maskStyle = useMemoVal<StyleMap>(() => {
    if (overflow <= 0) return {};
    return {
      maskImage: EDGE_MASK,
      WebkitMaskImage: EDGE_MASK,
      "--fade-l": hovered ? EDGE_ON : EDGE_OFF,
      "--fade-r": hovered && reachedEnd ? EDGE_OFF : EDGE_ON,
      transition: FADE_EASE,
    } as StyleMap;
  }, [overflow, hovered, reachedEnd]);

  const traveling = hovered && overflow > 0;
  const innerStyle: StyleMap = {
    transform: traveling
      ? `translateX(-${overflow + EXTRA_TRAVEL}px)`
      : "translateX(0)",
    transition: hovered
      ? `transform ${scrollDuration(overflow)}ms linear`
      : `transform ${BACK_MS}ms ease`,
  };

  return (
    <span
      ref={outerRef}
      className={`relative block min-w-0 overflow-hidden text-left ${extraClass}`}
      style={{ ...style, ...maskStyle }}
      onMouseEnter={() => {
        measure();
        setSelfHovered(true);
      }}
      onMouseLeave={() => setSelfHovered(false)}
    >
      <span
        ref={innerRef}
        className={INNER_LABEL}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && e.propertyName === "transform")
            setReachedEnd(hovered && overflow > 0);
        }}
        style={innerStyle}
      >
        {text}
      </span>
    </span>
  );
}

export { ScrollableText };
