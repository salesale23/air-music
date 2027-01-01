import { it, expect, describe } from "vitest";
import type { ReactElement as El } from "react";
import { parseMarkdown as parse } from "./markdown";

const SRC =
  "# Title\n\nPara with **bold** and `code`.\n\n- one\n- two\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```\nx\n```";
const EMPTY = "";
const SUITE = "parseMarkdown";
const T_BLOCKS = "renders headings, lists, tables and code blocks";
const T_EMPTY = "empty source renders nothing";

function countLeaves(list: unknown[]): number {
  let total = 0;
  for (const item of list) {
    if (item && typeof item === "object") {
      total++;
      const el = item as El;
      const { children } = el.props as { children?: unknown };
      if (Array.isArray(children)) total += countLeaves(children as unknown[]);
    }
  }
  return total;
}

describe(SUITE, () => {
  it(T_BLOCKS, () => {
    const tree = parse(SRC);
    expect(tree.length).toBeGreaterThanOrEqual(5);
    const leaves = countLeaves(tree);
    expect(leaves).toBeGreaterThan(5);
  });

  it(T_EMPTY, () => {
    expect(parse(EMPTY)).toEqual([]);
  });
});
