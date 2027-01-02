import { Fragment, type ReactNode } from "react";
import { openExternalUrl } from "@/shared/lib/openExternal";

export type MarkdownLinkHandler = (href: string) => void;

interface InlinePart {
  kind: "plain" | "bold" | "code" | "link";
  text: string;
  href?: string;
}

const MAX_INLINE_STEPS = 200;
const BOLD_MARK = "**";
const CODE_MARK = "`";
const LINK_OPEN = "[";
const AUTO_LINK_PREFIX = "<http";

const INLINE_LINK = /^\[([^\]]+)\]\(([^)]+)\)/;
const ANGLE_LINK = /^<(https?:[^>]+)>/;
const SOCIAL_LINK = /^@(\w+)@/;

const FENCE_LINE = /^```/;
const BLANK_LINE = /^\s*$/;
const RULE_LINE = /^---+$/;
const HEADING_LINE = /^(#{1,6})\s+(.*)$/;
const UNORDERED_ITEM = /^\s*[-*]\s+/;
const ORDERED_ITEM = /^\s*\d+\.\s+/;
const QUOTE_ITEM = /^>\s?/;
const PARAGRAPH_STOP = /^(#{1,6}\s|```|\s*[-*]\s|\s*\d+\.\s|>\s?|\|)/;
const TABLE_EDGE_PIPES = /^\||\|$/g;

const CODE_CLASS =
  "rounded-[4px] bg-fill px-[4px] py-[1px] font-mono text-[12px]";
const LINK_CLASS =
  "font-[600] text-text-primary underline decoration-text-tertiary underline-offset-[3px] hover:decoration-text-primary";
const HEADING_CLASSES: Record<number, string> = {
  1: "mt-[2px] mb-[14px] text-[24px] font-[700] leading-tight text-text-primary",
  2: "mt-[22px] mb-[8px] text-[18px] font-[700] text-text-primary",
};
const HEADING_SMALL_CLASS =
  "mt-[16px] mb-[6px] text-[15px] font-[600] text-text-primary";
const LIST_ITEM_CLASS = "text-body leading-relaxed text-text-secondary";
const PARAGRAPH_CLASS =
  "my-[7px] text-body leading-relaxed text-text-secondary";
const PRE_CLASS =
  "my-[12px] overflow-x-auto rounded-item bg-fill p-[12px] font-mono text-[12px] leading-relaxed text-text-secondary";
const TABLE_WRAP_CLASS =
  "my-[12px] overflow-x-auto rounded-item border border-fill-hover";
const TABLE_HEAD_CLASS =
  "border-b border-fill-hover bg-fill px-[10px] py-[7px] font-[600] text-text-primary";
const TABLE_CELL_CLASS =
  "border-b border-fill px-[10px] py-[7px] align-top text-text-secondary";

/** index of the first inline markup opener in `rest`, or Infinity when there is none */
function firstOpener(rest: string): number {
  let first = Infinity;
  for (const opener of [BOLD_MARK, CODE_MARK, LINK_OPEN, AUTO_LINK_PREFIX]) {
    const at = rest.indexOf(opener);
    if (at >= 0 && at < first) first = at;
  }
  return first;
}

/** cuts inline text into plain runs, bold, code and links */
function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  const push = (part: InlinePart) => {
    if (part.text) parts.push(part);
  };
  let rest = text;
  let steps = 0;
  while (rest.length > 0 && steps < MAX_INLINE_STEPS) {
    steps += 1;
    const openAt = firstOpener(rest);
    if (!Number.isFinite(openAt)) {
      push({ text: rest, kind: "plain" });
      break;
    }
    if (openAt > 0) push({ text: rest.slice(0, openAt), kind: "plain" });
    rest = rest.slice(openAt);

    if (rest.startsWith(BOLD_MARK)) {
      const close = rest.indexOf(BOLD_MARK, 2);
      if (close > 2) {
        push({ text: rest.slice(2, close), kind: "bold" });
        rest = rest.slice(close + 2);
        continue;
      }
    }
    if (rest.startsWith(CODE_MARK)) {
      const close = rest.indexOf(CODE_MARK, 1);
      if (close > 1) {
        push({ text: rest.slice(1, close), kind: "code" });
        rest = rest.slice(close + 1);
        continue;
      }
    }
    if (rest.startsWith(LINK_OPEN)) {
      const link = rest.match(INLINE_LINK);
      if (link) {
        push({ text: link[1]!, kind: "link", href: link[2] });
        rest = rest.slice(link[0].length);
        continue;
      }
    }
    const auto = rest.match(ANGLE_LINK) ?? rest.match(SOCIAL_LINK);
    if (auto) {
      push({ text: auto[1]!, kind: "link", href: auto[1] });
      rest = rest.slice(auto[0].length);
      continue;
    }
    push({ text: rest.slice(0, 1), kind: "plain" });
    rest = rest.slice(1);
  }
  return parts;
}

function openLink(href: string, onLink?: MarkdownLinkHandler): void {
  if (onLink) onLink(href);
  else openExternalUrl(href);
}

function renderInline(
  text: string,
  keyBase: string,
  onLink?: MarkdownLinkHandler,
): ReactNode[] {
  return parseInline(text).map((part, index) => {
    const key = keyBase + ":" + index;
    if (part.kind === "bold") return <strong key={key}>{part.text}</strong>;
    if (part.kind === "code") {
      return (
        <code key={key} className={CODE_CLASS}>
          {part.text}
        </code>
      );
    }
    if (part.kind === "link" && part.href) {
      const href = part.href;
      return (
        <a
          key={key}
          href={href}
          onClick={(e) => {
            e.preventDefault();
            openLink(href, onLink);
          }}
          className={LINK_CLASS}
        >
          {part.text}
        </a>
      );
    }
    return <Fragment key={key}>{part.text}</Fragment>;
  });
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(TABLE_EDGE_PIPES, "")
    .split("|")
    .map((cell) => cell.trim());
}

function renderTable(
  key: string,
  header: string[],
  rows: string[][],
  onLink?: MarkdownLinkHandler,
): ReactNode {
  return (
    <div key={key} className={TABLE_WRAP_CLASS}>
      <table className="w-full border-collapse text-left text-[13px]">
        <thead>
          <tr>
            {header.map((cell, ci) => (
              <th key={ci} className={TABLE_HEAD_CLASS}>
                {renderInline(cell, key + "h" + ci, onLink)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => (
                <td key={ci} className={TABLE_CELL_CLASS}>
                  {renderInline(cell, key + "r" + ri + "c" + ci, onLink)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderList(
  key: string,
  ordered: boolean,
  items: string[],
  onLink?: MarkdownLinkHandler,
): ReactNode {
  const children = items.map((item, idx) => (
    <li key={idx} className={LIST_ITEM_CLASS}>
      {renderInline(item, key + ":" + idx, onLink)}
    </li>
  ));
  const className = ordered
    ? "my-[8px] list-decimal space-y-[4px] pl-[20px]"
    : "my-[8px] list-disc space-y-[4px] pl-[20px]";
  if (ordered) {
    return (
      <ol key={key} className={className}>
        {children}
      </ol>
    );
  }
  return (
    <ul key={key} className={className}>
      {children}
    </ul>
  );
}

/**
 * Renders the small markdown subset the in-app help docs use (headings, paragraphs, lists,
 * tables, quotes, fenced code and inline bold/code/links) straight to React nodes.
 */
export function parseMarkdown(
  source: string,
  onLink?: MarkdownLinkHandler,
): ReactNode[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out: ReactNode[] = [];
  let cursor = 0;
  let counter = 0;
  const nextKey = () => "md:" + counter++;

  const takeRun = (matches: (line: string) => boolean): string[] => {
    const run: string[] = [];
    while (cursor < lines.length && matches(lines[cursor]!)) {
      run.push(lines[cursor]!);
      cursor += 1;
    }
    return run;
  };

  while (cursor < lines.length) {
    const line = lines[cursor]!;

    if (FENCE_LINE.test(line)) {
      cursor += 1;
      const body = takeRun((candidate) => !FENCE_LINE.test(candidate));
      cursor += 1;
      out.push(
        <pre key={nextKey()} className={PRE_CLASS}>
          {body.join("\n")}
        </pre>,
      );
      continue;
    }
    if (BLANK_LINE.test(line)) {
      cursor += 1;
      continue;
    }
    if (RULE_LINE.test(line.trim())) {
      out.push(<hr key={nextKey()} className="my-[16px] border-fill-hover" />);
      cursor += 1;
      continue;
    }

    const heading = line.match(HEADING_LINE);
    if (heading) {
      const level = heading[1]!.length;
      const text = renderInline(heading[2]!, nextKey(), onLink);
      const className = HEADING_CLASSES[level] ?? HEADING_SMALL_CLASS;
      out.push(
        <div key={nextKey()} className={className}>
          {text}
        </div>,
      );
      cursor += 1;
      continue;
    }

    const nextLine = lines[cursor + 1];
    if (
      line.trim().startsWith("|") &&
      nextLine !== undefined &&
      nextLine.includes("-") &&
      nextLine.includes("|")
    ) {
      const header = splitRow(line);
      cursor += 2;
      const body = takeRun((candidate) => candidate.trim().startsWith("|"));
      out.push(renderTable(nextKey(), header, body.map(splitRow), onLink));
      continue;
    }

    if (UNORDERED_ITEM.test(line)) {
      const key = nextKey();
      const items = takeRun((candidate) => UNORDERED_ITEM.test(candidate)).map(
        (item) => item.replace(UNORDERED_ITEM, ""),
      );
      out.push(renderList(key, false, items, onLink));
      continue;
    }
    if (ORDERED_ITEM.test(line)) {
      const key = nextKey();
      const items = takeRun((candidate) => ORDERED_ITEM.test(candidate)).map(
        (item) => item.replace(ORDERED_ITEM, ""),
      );
      out.push(renderList(key, true, items, onLink));
      continue;
    }
    if (QUOTE_ITEM.test(line)) {
      const key = nextKey();
      const quoted = takeRun((candidate) => QUOTE_ITEM.test(candidate)).map(
        (item) => item.replace(QUOTE_ITEM, ""),
      );
      out.push(
        <blockquote
          key={key}
          className="my-[10px] border-l-[3px] border-fill-hover pl-[12px] text-text-secondary"
        >
          {renderInline(quoted.join(" "), key, onLink)}
        </blockquote>,
      );
      continue;
    }

    const paragraph = [line];
    cursor += 1;
    while (
      cursor < lines.length &&
      lines[cursor]!.trim() &&
      !PARAGRAPH_STOP.test(lines[cursor]!)
    ) {
      paragraph.push(lines[cursor]!);
      cursor += 1;
    }
    const paragraphKey = nextKey();
    out.push(
      <p key={paragraphKey} className={PARAGRAPH_CLASS}>
        {renderInline(paragraph.join(" "), paragraphKey, onLink)}
      </p>,
    );
  }
  return out;
}
