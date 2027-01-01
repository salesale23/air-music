// Public i18n API: provider, locale helpers, translator utilities and options.

export { I18nProvider, useTranslation } from "./I18nProvider";

export { getStoredLocale, storeLocale, getBrowserLocale } from "./locale";
export type { Locale } from "./locale";

export {
  createTranslatorSync,
  flatten,
  formatTemplate,
  t,
  getTranslationsForAllLocales,
} from "./translator";
export type { TFunction, TranslationDict } from "./translator";

export { LOCALE_OPTIONS } from "./options";
