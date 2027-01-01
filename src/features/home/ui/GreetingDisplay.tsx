import {
  Fragment,
  useCallback,
  useLayoutEffect,
  useRef,
  type CSSProperties,
} from "react";

export interface GreetingDisplayProps {
  /** Full greeting line, e.g. "Morning, Ade". */
  text: string;
  className?: string;
}

// The stage owns the hero cell and never changes size with the name, so a
// long name can only shrink/wrap the text inside it - it can't push anything.
const STAGE_CLASS =
  "relative h-full min-h-[200px] w-full md:min-h-[228px] lg:min-h-[244px]";
const BOX_CLASS =
  "pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden";
const TEXT_CLASS =
  "rd-greeting m-0 text-center font-rd-display font-bold rd-wide text-rd-on-surface select-none [text-wrap:balance]";
// one unit per word: words never split (so a line can't start with a comma or
// similar), and only a word wider than the whole stage breaks inside itself
// rd-greeting-word: the word rises out of a blur, one word after another
// (--rd-word is the word's position in the greeting; --rd-word-dur/-step/-delay
// pace the sequence so the whole greeting runs for GREETING_TOTAL_MS)
const WORD_CLASS =
  "rd-greeting-word inline-block max-w-full [overflow-wrap:anywhere]";
// rd-greeting-glow: the soft accent light behind the words breathes slowly
// (globals.css draws it as a radial bloom that fades to transparent inside
// the stage, so no edge or rectangle is visible behind the greeting)
const GLOW_CLASS = "rd-greeting-glow";

// The greeting entrance reads as one slow arrival: the first word starts almost
// at once and the last word settles at GREETING_TOTAL_MS. With two or more
// words each word gets at most WORD_MAX_MS and the rest of the time is split
// evenly between the gaps, so the total holds for any greeting or language;
// a single word simply takes the whole span.
const GREETING_TOTAL_MS = 4000;
const WORD_DELAY_MS = 120;
const WORD_MAX_MS = 2000;

/** Per-word CSS timing variables for the greeting entrance. */
function wordTiming(wordCount: number): {
  dur: string;
  step: string;
  delay: string;
} {
  const span = GREETING_TOTAL_MS - WORD_DELAY_MS;
  const dur = wordCount <= 1 ? span : Math.min(WORD_MAX_MS, span / 2);
  const step = wordCount > 1 ? (span - dur) / (wordCount - 1) : 0;
  return { dur: `${dur}ms`, step: `${step}ms`, delay: `${WORD_DELAY_MS}ms` };
}

const LINE_HEIGHT = 0.96;
const MIN_FONT_PX = 14;
const MAX_FONT_PX = 112;
// The fitted size is scaled down a little so the greeting keeps some air
// inside its cell; it still grows and shrinks with the cell and the name.
const FIT_SCALE = 0.88;
const FIT_TOLERANCE_PX = 0.5;
// .rd-wide draws the greeting 8% wider around its centre (globals.css).
const WIDE_SCALE = 1.08;

/**
 * Big hero greeting that always fits its cell: the largest font size (up to
 * MAX_FONT_PX) at which the whole text fits the fixed stage is chosen by
 * measuring the real rendered text, then drawn at FIT_SCALE of that size;
 * long names wrap onto more lines and, when that is not enough (e.g. one very
 * long word), shrink further.
 */
function GreetingDisplay({ text, className = "" }: GreetingDisplayProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLParagraphElement | null>(null);

  const fit = useCallback(() => {
    const box = boxRef.current;
    const node = textRef.current;
    if (!box || !node) return;
    const boxWidth = box.clientWidth;
    const maxHeight = box.clientHeight;
    if (boxWidth <= 0 || maxHeight <= 0) return;

    // The paragraph is drawn WIDE_SCALE wider than its layout box, so it is
    // laid out narrower than the stage: the widened text then stays inside
    // the stage at every window size and no edge letter is clipped.
    const maxWidth = Math.max(0, (boxWidth - FIT_TOLERANCE_PX) / WIDE_SCALE);
    node.style.width = `${maxWidth}px`;

    const fitsAt = (size: number) => {
      node.style.fontSize = `${size}px`;
      node.style.lineHeight = `${LINE_HEIGHT}`;
      return (
        node.scrollHeight <= maxHeight + FIT_TOLERANCE_PX &&
        node.scrollWidth <= node.clientWidth + 1
      );
    };

    let best = MIN_FONT_PX;
    if (fitsAt(MAX_FONT_PX)) {
      best = MAX_FONT_PX;
    } else {
      let low = MIN_FONT_PX;
      let high = MAX_FONT_PX - 1;
      while (low <= high) {
        const mid = (low + high) >> 1;
        if (fitsAt(mid)) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
    }
    const sized = Math.max(MIN_FONT_PX, Math.round(best * FIT_SCALE));
    fitsAt(sized);
    node.dataset.greetingSize = String(sized);
  }, []);

  useLayoutEffect(() => {
    fit();

    const stage = stageRef.current;
    let observer: ResizeObserver | null = null;
    if (stage && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => fit());
      observer.observe(stage);
    }

    // the chosen size depends on the real font metrics: refit once Inter lands
    let cancelled = false;
    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    fonts?.ready
      .then(() => {
        if (!cancelled) fit();
      })
      .catch(() => {});
    fonts?.addEventListener?.("loadingdone", fit);

    return () => {
      cancelled = true;
      observer?.disconnect();
      fonts?.removeEventListener?.("loadingdone", fit);
    };
  }, [fit, text]);

  const words = text.split(/\s+/).filter(Boolean);
  const timing = wordTiming(words.length);

  return (
    <div ref={stageRef} className={`${STAGE_CLASS} ${className}`.trim()}>
      <div ref={boxRef} className={BOX_CLASS}>
        {/* keyed by the text so a new greeting (e.g. morning -> afternoon)
            remounts the paragraph and replays the word-by-word entrance */}
        <p
          key={text}
          ref={textRef}
          aria-live="polite"
          className={TEXT_CLASS}
          style={{
            width: `calc(100% / ${WIDE_SCALE})`,
            fontSize: MIN_FONT_PX,
            lineHeight: LINE_HEIGHT,
          }}
        >
          <span aria-hidden="true" className={GLOW_CLASS} />
          {words.map((word, index) => (
            <Fragment key={`${index}-${word}`}>
              {index > 0 ? " " : null}
              <span
                className={WORD_CLASS}
                style={
                  {
                    "--rd-word": index,
                    "--rd-word-dur": timing.dur,
                    "--rd-word-step": timing.step,
                    "--rd-word-delay": timing.delay,
                  } as CSSProperties
                }
              >
                {word}
              </span>
            </Fragment>
          ))}
        </p>
      </div>
    </div>
  );
}

export default GreetingDisplay;
