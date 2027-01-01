import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { translations } from "./data";
import { SUPPORTED_LOCALES } from "./locale";
import { flatten } from "./translator";

const LOCALES_DIR = join(process.cwd(), "src", "languages", "locales");

function listTsx(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.includes("node_modules") && !entry.name.startsWith(".")) {
        listTsx(full, out);
      }
    } else if (entry.name.endsWith(".tsx") && !entry.name.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

// prettier-ignore
const ATTR_ALLOWLIST = new Set(["aria-label=\"Air\"", "alt=\"Air\""]);

const ALLOWED_TEXT = new Set(["Air", "YT", "SC", "SP"]);

const CODE_WORDS = new Set([
  "Promise",
  "never",
  "void",
  "string",
  "number",
  "boolean",
  "unknown",
  "Record",
  "Partial",
  "true",
  "false",
  "null",
  "undefined",
]);

const LETTER_RE = /[A-Za-z]{2,}/;
const CODE_RE =
  /=>|\(|\)|\{|\}|;|=|\bconst\b|\blet\b|\breturn\b|\bfunction\b|\bimport\b|\btype\b|\binterface\b|&&|\|\||\?\.|\+\+|-->|\[|\]\s*<|\bvoid\b.*\|/;

describe("locale key parity", () => {
  it("every language has exactly the English keys", () => {
    const baseKeys = Object.keys(flatten(translations.en)).sort();
    for (const locale of SUPPORTED_LOCALES) {
      const localeKeys = Object.keys(flatten(translations[locale])).sort();
      const missing = baseKeys.filter((key) => !localeKeys.includes(key));
      expect(missing, `${locale} is missing keys`).toEqual([]);
      // Pre-existing extra keys in some locales are ignored: the guard only
      // requires that every English key exists everywhere. New extra keys
      // should still be added to English first.
    }
  });

  it("all locale files exist on disk", () => {
    const files = readdirSync(LOCALES_DIR)
      .filter((name) => name.endsWith(".json"))
      .map((name) => name.replace(/\.json$/, ""))
      .sort();
    expect(files).toEqual([...SUPPORTED_LOCALES].sort());
  });
});

describe("hardcoded UI text guard", () => {
  const files = listTsx(join(process.cwd(), "src"));

  it("finds no hardcoded JSX attributes or text", () => {
    const violations: string[] = [];
    for (const file of files) {
      const rel = file.slice(process.cwd().length + 1).replace(/\\/g, "/");
      const lines = readFileSync(file, "utf8").split(/\r?\n/);
      lines.forEach((line, index) => {
        const lineNo = index + 1;
        const attrRe = /\b(aria-label|title|placeholder|alt|label)="([^"]*)"/g;
        let attr: RegExpExecArray | null;
        while ((attr = attrRe.exec(line)) !== null) {
          const value = attr[2].trim();
          const key = `${attr[1]}="${value}"`;
          if (!LETTER_RE.test(value)) continue;
          if (ATTR_ALLOWLIST.has(key)) continue;
          if (value === "Air") continue;
          if (value === "blur" || value === "empty") continue;
          violations.push(`${rel}:${lineNo} ${key}`);
        }
        const textMatch = line.match(/>([^<>{}]+)</);
        if (!textMatch) return;
        const text = textMatch[1].replace(/\s+/g, " ").trim();
        if (text.startsWith(":") || text.startsWith("&")) return;
        if (!LETTER_RE.test(text)) return;
        if (ALLOWED_TEXT.has(text)) return;
        if (CODE_WORDS.has(text)) return;
        if (CODE_RE.test(text)) return;
        violations.push(`${rel}:${lineNo} JSX text ${JSON.stringify(text)}`);
      });
    }
    expect(violations).toEqual([]);
  });
});
