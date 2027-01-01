import { AUTO_CHART_COUNTRY } from "./store/chartCountryStore";

/** countries and regions with a YouTube Music chart, offered in Settings */
export const CHART_COUNTRY_CODES: readonly string[] = [
  "AE", "AL", "AR", "AT", "AU", "BA", "BE", "BG", "BR", "BY", "CA", "CH",
  "CL", "CN", "CO", "CR", "CY", "CZ", "DE", "DK", "DZ", "EC", "EE", "EG",
  "ES", "FI", "FR", "GB", "GH", "GR", "GT", "HK", "HR", "HU", "ID", "IE",
  "IL", "IN", "IS", "IT", "JO", "JP", "KE", "KR", "KZ", "LB", "LT", "LU",
  "LV", "MA", "MK", "MT", "MX", "MY", "NG", "NL", "NO", "NZ", "PA", "PE",
  "PH", "PK", "PL", "PR", "PT", "PY", "QA", "RO", "RS", "RU", "SA", "SE",
  "SG", "SI", "SK", "TH", "TN", "TR", "TW", "UA", "US", "UY", "VE", "VN",
  "ZA",
];

/** localized region name, falling back to the code when Intl cannot name it */
export function chartCountryName(
  code: string,
  locale: string,
  fallback: string,
): string {
  try {
    const names = new Intl.DisplayNames([locale], { type: "region" });
    return names.of(code) ?? fallback;
  } catch {
    return fallback;
  }
}

/** dropdown entries for the chart country setting: auto, worldwide, then countries by name */
export function chartCountryOptions(
  locale: string,
  tr: (key: string) => string,
): Array<{ value: string; label: string }> {
  const auto = tr("settings.chart_country.auto");
  const options = [
    { value: AUTO_CHART_COUNTRY, label: auto },
    { value: "ZZ", label: tr("settings.chart_country.worldwide") },
    ...CHART_COUNTRY_CODES.map((code) => ({
      value: code,
      label: chartCountryName(code, locale, code),
    })),
  ];
  const head = options.slice(0, 2);
  const rest = options
    .slice(2)
    .sort((a, b) => a.label.localeCompare(b.label, locale));
  return [...head, ...rest];
}
