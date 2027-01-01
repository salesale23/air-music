import { describe, expect, it } from "vitest";
import {
  MODULE_COLUMNS,
  balanceColumns,
  defaultLayout,
  hiddenColumns,
  insertBefore,
  isHidden,
  moveToColumnEnd,
  reconcileLayout,
  sameLayout,
  swapModules,
  visibleColumns,
} from "./moduleLayout";

const KEYS = ["tracks", "artists", "pinned", "recent", "repeat"];
const base = () => defaultLayout(KEYS);
const pinnedHidden = () => moveToColumnEnd(base(), "pinned", MODULE_COLUMNS);

describe("balanceColumns", () => {
  it("deals a lone column across both sides in order", () => {
    const balanced = balanceColumns([["a", "b", "c", "d"], [], [], []]);
    expect(balanced).toEqual([["a", "c"], ["b", "d"], [], []]);
  });

  it("does the same when only the right side is filled", () => {
    const balanced = balanceColumns([[], ["a", "b", "c"], ["h"], []]);
    expect(balanced).toEqual([["a", "c"], ["b"], ["h"], []]);
  });

  it("leaves two filled sides, one card and an empty profile alone", () => {
    const layouts = [
      [["a", "b", "c"], ["d"], [], []],
      [["a"], [], [], []],
      [[], [], ["h"], []],
    ];
    for (const layout of layouts) {
      expect(balanceColumns(layout)).toBe(layout);
    }
  });
});

describe("profile module layout", () => {
  it("deals modules left and right in order", () => {
    expect(base()).toEqual([
      ["tracks", "pinned", "repeat"],
      ["artists", "recent"],
      [],
      [],
    ]);
  });

  it("swaps two modules across columns", () => {
    expect(swapModules(base(), "artists", "repeat")).toEqual([
      ["tracks", "pinned", "artists"],
      ["repeat", "recent"],
      [],
      [],
    ]);
  });

  it("moves a module to the bottom of another column", () => {
    expect(moveToColumnEnd(base(), "tracks", 1)).toEqual([
      ["pinned", "repeat"],
      ["artists", "recent", "tracks"],
      [],
      [],
    ]);
  });

  it("returns the same layout when nothing moves", () => {
    const layout = base();
    expect(moveToColumnEnd(layout, "repeat", 0)).toBe(layout);
    expect(swapModules(layout, "recent", "recent")).toBe(layout);
  });

  it("keeps saved order, drops missing and adds new modules", () => {
    const saved = [
      ["recent", "gone"],
      ["tracks", "artists", "pinned"],
    ];
    expect(reconcileLayout(saved, KEYS)).toEqual([
      ["recent", "repeat"],
      ["tracks", "artists", "pinned"],
      [],
      [],
    ]);
  });

  it("hides a module into the hidden columns", () => {
    const hidden = pinnedHidden();
    expect([visibleColumns(hidden), hiddenColumns(hidden)]).toEqual([
      [
        ["tracks", "repeat"],
        ["artists", "recent"],
      ],
      [["pinned"], []],
    ]);
    expect([isHidden(hidden, "pinned"), isHidden(hidden, "tracks")]).toEqual([
      true,
      false,
    ]);
  });

  it("inserts across sections without pushing the target out", () => {
    const hidden = pinnedHidden();
    expect(insertBefore(hidden, "recent", "pinned")).toEqual([
      ["tracks", "repeat"],
      ["artists"],
      ["recent", "pinned"],
      [],
    ]);
    expect(insertBefore(hidden, "pinned", "artists")).toEqual([
      ["tracks", "repeat"],
      ["pinned", "artists", "recent"],
      [],
      [],
    ]);
    expect(insertBefore(hidden, "pinned", "pinned")).toBe(hidden);
  });

  it("keeps hidden modules hidden and puts new ones on the profile", () => {
    const saved = [["tracks"], ["artists"], ["pinned"], ["recent"]];
    expect(reconcileLayout(saved, KEYS)).toEqual([
      ["tracks", "repeat"],
      ["artists"],
      ["pinned"],
      ["recent"],
    ]);
  });

  it("compares layouts by content", () => {
    expect(sameLayout(base(), base())).toBe(true);
    expect(sameLayout(base(), swapModules(base(), "tracks", "recent"))).toBe(
      false,
    );
  });
});
