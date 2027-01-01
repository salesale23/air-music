
import faqRaw from "../../../../../docs/FAQ.md?raw";
import privacyRaw from "../../../../../docs/PRIVACY.md?raw";
import storageRaw from "../../../../../docs/STORAGE.md?raw";
import i18nRaw from "../../../../../docs/I18N.md?raw";
import termsRaw from "../../../../../docs/TERMS.md?raw";
import { LOCALE_OPTIONS } from "@/languages/options";

export type HelpDocId = "faq" | "privacy" | "terms" | "storage" | "i18n";

export interface HelpDoc {
  id: HelpDocId;
  titleKey: string;
  source: string;
}

/** Language list built from the app's own picker, so it updates itself. */
export const HELP_LANGUAGES_LIST =
  LOCALE_OPTIONS.length + " languages: " + LOCALE_OPTIONS.map((o) => String(o.label)).join(", ") + ".";

function applyTokens(source: string): string {
  return source.split("@LANGUAGES@").join(HELP_LANGUAGES_LIST);
}

export const HELP_DOCS: HelpDoc[] = [
  { id: "faq", titleKey: "settings.help.faq", source: applyTokens(faqRaw) },
  { id: "privacy", titleKey: "settings.help.privacy", source: applyTokens(privacyRaw) },
  { id: "terms", titleKey: "settings.help.terms", source: applyTokens(termsRaw) },
  { id: "storage", titleKey: "settings.help.storage", source: applyTokens(storageRaw) },
  { id: "i18n", titleKey: "settings.help.i18n", source: applyTokens(i18nRaw) },
];

export function helpDocById(id: string): HelpDoc | undefined {
  return HELP_DOCS.find((d) => d.id === id);
}

const DOC_ID_BY_FILENAME: Record<string, HelpDocId> = {
  "faq.md": "faq",
  "privacy.md": "privacy",
  "terms.md": "terms",
  "storage.md": "storage",
  "i18n.md": "i18n",
};

export function helpDocIdForHref(href: string): HelpDocId | undefined {
  const clean = href.split("#")[0].split("/").pop()?.toLowerCase() ?? "";
  return DOC_ID_BY_FILENAME[clean];
}