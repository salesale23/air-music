import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getBrowserLocale,
  getStoredLocale,
  storeLocale,
  SUPPORTED_LOCALES,
} from "./locale";
import { translations } from "./data";
import { LOCALE_OPTIONS } from "./options";

function memoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    clear: () => {
      entries.clear();
    },
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => {
      entries.delete(key);
    },
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

function stubBrowserLanguages(languages: string[]) {
  vi.stubGlobal("window", { navigator: { language: languages[0], languages } });
}

describe("locale", () => {
  beforeEach(() => {
    const storage = memoryStorage();
    vi.stubGlobal("window", {
      localStorage: storage,
      navigator: { language: "en-US", languages: ["en-US"] },
    });
    vi.stubGlobal("localStorage", storage);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("defaults to en", () => {
    expect(getStoredLocale()).toBe("en");
  });

  it.each(SUPPORTED_LOCALES)("stores and retrieves %s", (locale) => {
    storeLocale(locale);
    expect(getStoredLocale()).toBe(locale);
  });

  it("migrates legacy 'ua' stored value to 'uk'", () => {
    localStorage.setItem("air_locale", "ua");
    expect([getStoredLocale(), localStorage.getItem("air_locale")]).toEqual([
      "uk",
      "uk",
    ]);
  });

  it("falls back to browser locale on invalid stored value", () => {
    localStorage.setItem("air_locale", "nl");
    expect(getStoredLocale()).toBe("en");
  });
});

describe("getBrowserLocale", () => {
  afterEach(() => vi.unstubAllGlobals());

  const browserCases: Array<[string, string]> = [
    ["ru-RU", "ru"],
    ["es-ES", "es"],
    ["uk-UA", "uk"],
    ["ua-UA", "uk"],
    ["de-DE", "de"],
    ["it-IT", "it"],
    ["fr-FR", "fr"],
    ["pl-PL", "pl"],
    ["tr-TR", "tr"],
    ["pt-BR", "pt"],
    ["pt-PT", "pt"],
    ["en-GB", "en"],
  ];

  it.each(browserCases)(
    "returns the matching locale when navigator.language is %s",
    (language, expected) => {
      stubBrowserLanguages([language, "en-US"]);
      expect(getBrowserLocale()).toBe(expected);
    },
  );

  it("falls back to ru for unknown locales", () => {
    stubBrowserLanguages(["nl-NL"]);
    expect(getBrowserLocale()).toBe("ru");
  });

  it("returns ru on server side", () => {
    vi.stubGlobal("window", undefined);
    expect(getBrowserLocale()).toBe("ru");
  });
});

describe("registered locales", () => {
  it("ships a translation file and a picker option for every supported locale", () => {
    const picker = LOCALE_OPTIONS.map(({ value }) => value).sort();
    const supported = [...SUPPORTED_LOCALES].sort();
    expect(picker).toEqual(supported);
    const populated = SUPPORTED_LOCALES.every(
      (locale) => Object.keys(translations[locale]).length > 0,
    );
    expect(populated).toBe(true);
  });
});
