export const SUPPORTED_LOCALES = [
  "en",
  "ru",
  "uk",
  "es",
  "de",
  "it",
  "fr",
  "pl",
  "tr",
  "pt",
  "id",
  "af",
  "hi",
  "hu",
  "ja",
  "ko",
  "zh",
  "ro",
] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

const LOCALE_STORAGE_KEY = "air_locale";

const LANGUAGE_ALIASES: Record<string, Locale> = {
  ua: "uk",
  zh_CN: "zh",
  zh_TW: "zh",
  zh_HK: "zh",
  zh_SG: "zh",
  "zh-CN": "zh",
  "zh-TW": "zh",
  "zh-HK": "zh",
  "zh-SG": "zh",
};

function isLocale(value: string): value is Locale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

function localeForCode(code: string): Locale | null {
  const key = code.toLowerCase();
  if (isLocale(key)) return key;
  return LANGUAGE_ALIASES[key] ?? LANGUAGE_ALIASES[code] ?? null;
}

export function getStoredLocale(): Locale {
  if (typeof window === "undefined" || !window.localStorage) return "en";
  const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  if (stored && isLocale(stored)) return stored;
  const alias = stored ? localeForCode(stored) : null;
  if (stored && alias) {
    storeLocale(alias);
    return alias;
  }
  return getBrowserLocale();
}

export function storeLocale(locale: Locale): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  }
}

export function getBrowserLocale(): Locale {
  if (typeof window === "undefined") return "ru";
  const langs = window.navigator.languages ?? [window.navigator.language];
  for (const language of langs) {
    const resolved = localeForCode(language.slice(0, 2));
    if (resolved) return resolved;
  }
  return "ru";
}
