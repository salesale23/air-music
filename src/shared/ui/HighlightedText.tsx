import { memo, useMemo, type ReactNode } from "react";
import { findHighlightRanges } from "@/shared/utils/trackSearch";

interface HighlightedTextProps {
  text: string;
  query?: string;
}

const MARK_CLASS =
  "rounded-[3px] bg-text-primary/[0.16] text-inherit [box-decoration-break:clone]";

/** plain text and <mark> pieces alternating over the given ranges */
function markRanges(
  text: string,
  ranges: Array<[number, number]>,
): ReactNode[] {
  const parts: ReactNode[] = [];
  let cursor = 0;
  ranges.forEach(([start, end], i) => {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={i} className={MARK_CLASS}>
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

/** Text with the parts matching `query` softly marked (search results). */
function HighlightedText({ text, query }: HighlightedTextProps) {
  const ranges = useMemo(
    () => (query ? findHighlightRanges(text, query) : []),
    [text, query],
  );
  if (ranges.length === 0) return <>{text}</>;
  return <>{markRanges(text, ranges)}</>;
}

export default memo(HighlightedText);
