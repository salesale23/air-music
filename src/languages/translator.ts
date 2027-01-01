import { SUPPORTED_LOCALES, type Locale } from "./locale";
import { translations } from "./data";

export type TranslationDict = Record<string, string>;

/** Flattens nested translation objects into dotted keys. */
export function flatten(
  source: Record<string, unknown>,
  base = "",
): TranslationDict {
  const flat: TranslationDict = {};
  for (const [entryKey, entryValue] of Object.entries(source)) {
    const fullKey = base ? `${base}.${entryKey}` : entryKey;
    if (typeof entryValue === "string") {
      flat[fullKey] = entryValue;
    } else if (entryValue && typeof entryValue === "object") {
      Object.assign(
        flat,
        flatten(entryValue as Record<string, unknown>, fullKey),
      );
    }
  }
  return flat;
}

export type TFunction = (
  key: string,
  vars?: Record<string, string | number>,
) => string;

const dictCache = new Map<Locale, Record<string, string>>();
const pluralRuleCache = new Map<Locale, Intl.PluralRules>();

function readDictionary(locale: Locale): Record<string, string> {
  const cached = dictCache.get(locale);
  if (cached) return cached;
  const flat: Record<string, string> = {};
  const modules = translations[locale];
  if (modules) {
    Object.assign(flat, flatten(modules));
  }
  dictCache.set(locale, flat);
  return flat;
}

export function getTranslationsForAllLocales(key: string): string[] {
  const matches: string[] = [];
  for (const locale of SUPPORTED_LOCALES) {
    const entry = readDictionary(locale)[key];
    if (entry) {
      matches.push(entry);
    }
  }
  return matches;
}

function pluralRulesFor(locale: Locale): Intl.PluralRules {
  const existing = pluralRuleCache.get(locale);
  if (existing) return existing;
  const created = new Intl.PluralRules(locale);
  pluralRuleCache.set(locale, created);
  return created;
}

/** Replaces `{name}` placeholders in a template with the supplied values. */
export function formatTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  let output = template;
  for (const [name, value] of Object.entries(vars)) {
    output = output.replaceAll(`{${name}}`, String(value));
  }
  return output;
}

export function createTranslatorSync(locale: Locale): TFunction {
  const primary = readDictionary(locale);
  const fallback = locale === "en" ? primary : readDictionary("en");
  const plural = pluralRulesFor(locale);

  // plural forms are tried first, then the plain key, on the active locale
  // before the English fallback
  const resolveEntry = (
    key: string,
    vars?: Record<string, string | number>,
  ): string | undefined => {
    if (vars && typeof vars.count === "number") {
      const category = plural.select(vars.count);
      const pluralEntry =
        primary[`${key}_${category}`] ??
        primary[`${key}_plural`] ??
        fallback[`${key}_${category}`] ??
        fallback[`${key}_plural`];
      if (pluralEntry !== undefined) return pluralEntry;
    }
    return primary[key] ?? fallback[key];
  };

  return (key: string, vars?: Record<string, string | number>): string => {
    const entry = resolveEntry(key, vars);
    if (entry === undefined) {
      return key;
    }
    return vars ? formatTemplate(entry, vars) : entry;
  };
}

export function t(
  dict: TranslationDict,
  key: string,
  vars?: Record<string, string | number>,
): string {
  if (!dict) return key;
  let value = dict[key];
  if (value === undefined) return key;
  if (vars) value = formatTemplate(value, vars);
  return value;
}
