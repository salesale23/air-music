import { describe, it, expect } from "vitest";
import {
  flatten,
  t,
  formatTemplate,
  createTranslatorSync,
  type TranslationDict,
} from "./translator";

const mockDict: TranslationDict = {
  "common.loading": "Loading...",
  "common.signed_in": "Signed in as {user}",
  "player.queue_empty": "Queue is empty",
  "settings.tabs.general": "General",
  "common.added_to_library": "Added {type} to library",
};

describe("flatten", () => {
  const cases: Array<
    [Record<string, unknown>, string | undefined, Record<string, string>]
  > = [
    [
      { name: "Air", nested: { key: "val" } },
      "common",
      { "common.name": "Air", "common.nested.key": "val" },
    ],
    [{}, "test", {}],
    [{ str: "hello", num: 42, arr: [1] }, "a", { "a.str": "hello" }],
    [{ key: "val" }, undefined, { key: "val" }],
    [{ a: { b: { c: "deep" } } }, "x", { "x.a.b.c": "deep" }],
  ];
  const names = [
    "flattens nested object with prefix",
    "handles empty objects",
    "skips non-string values",
    "works without prefix",
    "handles deep nesting",
  ];

  cases.forEach(([input, prefix, expected], index) => {
    it(names[index], () => {
      expect(
        prefix === undefined ? flatten(input) : flatten(input, prefix),
      ).toEqual(expected);
    });
  });
});

describe("t", () => {
  it("looks up simple keys", () => {
    expect(t(mockDict, "common.loading")).toBe("Loading...");
  });

  it("returns the key itself when missing", () => {
    expect(t(mockDict, "nonexistent.key")).toBe("nonexistent.key");
  });

  it("interpolates template variables", () => {
    expect(t(mockDict, "common.signed_in", { user: "Alice" })).toBe(
      "Signed in as Alice",
    );
  });

  it("interpolates multiple variables", () => {
    expect(t(mockDict, "common.added_to_library", { type: "playlist" })).toBe(
      "Added playlist to library",
    );
  });

  it("returns key when dict is undefined", () => {
    expect(t(undefined as any, "some.key")).toBe("some.key");
  });
});

describe("formatTemplate", () => {
  it("replaces all {var} placeholders with replaceAll", () => {
    expect(
      formatTemplate("Hello {name}, welcome {name}!", { name: "World" }),
    ).toBe("Hello World, welcome World!");
  });

  it("leaves text unchanged when no placeholders", () => {
    expect(formatTemplate("Plain text", {})).toBe("Plain text");
  });

  it("leaves unmatched placeholders as-is", () => {
    expect(formatTemplate("Hi {name}", { other: "val" })).toBe("Hi {name}");
  });

  it("handles empty template string", () => {
    expect(formatTemplate("", { x: "y" })).toBe("");
  });
});

describe("createTranslatorSync with plurals", () => {
  it("translates and pluralizes correctly in Russian", () => {
    const tr = createTranslatorSync("ru");
    expect(tr("common.loading")).toBe("Загрузка");
    const rows: Array<[number, string]> = [
      [1, "1 трек"],
      [3, "3 трека"],
      [5, "5 треков"],
      [21, "21 трек"],
    ];
    for (const [count, text] of rows) {
      expect(tr("common.tracks", { count })).toBe(text);
    }
  });

  it("translates and pluralizes correctly in Ukrainian", () => {
    const tr = createTranslatorSync("uk");
    expect(tr("common.loading")).toBe("Завантаження");
    const rows: Array<[number, string]> = [
      [1, "1 трек"],
      [2, "2 треки"],
      [10, "10 треків"],
    ];
    for (const [count, text] of rows) {
      expect(tr("common.tracks", { count })).toBe(text);
    }
  });

  it("falls back to English when key is missing in target locale", () => {
    const tr = createTranslatorSync("ru");
    expect(tr("common.app.name")).toBe("Air");
  });
});
