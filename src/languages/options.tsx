import { Emoji } from "react-apple-emojis";
import type { SelectOption } from "@/shared/ui/Select";
import type { Locale } from "./locale";

const LOCALE_ROWS: { value: Locale; label: string; flag: string }[] = [
  { value: "en", label: "English", flag: "flag-united-kingdom" },
  { value: "es", label: "Espa\u00f1ol", flag: "flag-spain" },
  { value: "ru", label: "\u0420\u0443\u0441\u0441\u043a\u0438\u0439", flag: "flag-russia" },
  { value: "uk", label: "\u0423\u043a\u0440\u0430\u0457\u043d\u0441\u044c\u043a\u0430", flag: "flag-ukraine" },
  { value: "de", label: "Deutsch", flag: "flag-germany" },
  { value: "it", label: "Italiano", flag: "flag-italy" },
  { value: "fr", label: "Fran\u00e7ais", flag: "flag-france" },
  { value: "pl", label: "Polski", flag: "flag-poland" },
  { value: "tr", label: "T\u00fcrk\u00e7e", flag: "flag-turkey" },
  { value: "pt", label: "Portugu\u00eas (Brasil)", flag: "flag-brazil" },
  { value: "af", label: "Afrikaans", flag: "flag-south-africa" },
  { value: "hi", label: "\u0939\u093f\u0928\u094d\u0926\u0940", flag: "flag-india" },
  { value: "hu", label: "Magyar", flag: "flag-hungary" },
  { value: "ja", label: "\u65e5\u672c\u8a9e", flag: "flag-japan" },
  { value: "ko", label: "\ud55c\uad6d\uc5b4", flag: "flag-south-korea" },
  { value: "zh", label: "\u4e2d\u6587 (\u7b80\u4f53)", flag: "flag-china" },
  { value: "ro", label: "Rom\u00e2n\u0103", flag: "flag-romania" },
  { value: "id", label: "Bahasa Indonesia", flag: "flag-indonesia" },
];

// shared locale options used across auth-wall and settings modal
export const LOCALE_OPTIONS: SelectOption<Locale>[] = LOCALE_ROWS.map((row) => ({
  value: row.value,
  label: row.label,
  icon: <Emoji name={row.flag} width={16} />,
}));
