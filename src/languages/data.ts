import type { Locale } from "./locale";
import enLocale from "./locales/en.json";
import ruLocale from "./locales/ru.json";
import ukLocale from "./locales/uk.json";
import esLocale from "./locales/es.json";
import deLocale from "./locales/de.json";
import itLocale from "./locales/it.json";
import frLocale from "./locales/fr.json";
import plLocale from "./locales/pl.json";
import trLocale from "./locales/tr.json";
import ptLocale from "./locales/pt.json";
import idLocale from "./locales/id.json";
import afLocale from "./locales/af.json";
import hiLocale from "./locales/hi.json";
import huLocale from "./locales/hu.json";
import jaLocale from "./locales/ja.json";
import koLocale from "./locales/ko.json";
import zhLocale from "./locales/zh.json";
import roLocale from "./locales/ro.json";

// Every supported locale's message dictionary keyed by locale code.
export const translations: Record<Locale, Record<string, unknown>> = {
  en: enLocale,
  ru: ruLocale,
  uk: ukLocale,
  es: esLocale,
  de: deLocale,
  it: itLocale,
  fr: frLocale,
  pl: plLocale,
  tr: trLocale,
  pt: ptLocale,
  id: idLocale,
  af: afLocale,
  hi: hiLocale,
  hu: huLocale,
  ja: jaLocale,
  ko: koLocale,
  zh: zhLocale,
  ro: roLocale,
};
