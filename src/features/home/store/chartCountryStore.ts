import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { GLOBAL_CHARTS_COUNTRY } from "@/shared/data/trendingBrowse";

export const CHART_COUNTRY_STORAGE_KEY = "air_chart_country_v1";
/** saved value meaning "follow the system region" */
export const AUTO_CHART_COUNTRY = "auto";

interface ChartCountryState {
  /** ISO 3166-1 alpha-2 code, "ZZ" for worldwide, or "auto" for the system region */
  country: string;
  setCountry: (country: string) => void;
}

const COUNTRY_RE = /^[A-Z]{2}$/;

export function isChartCountryCode(value: unknown): value is string {
  return typeof value === "string" && COUNTRY_RE.test(value);
}

/**
 * The region part of the system locale, for example "en-GB" -> "GB". This is
 * the OS language/region setting, never GPS, network or IP geolocation.
 */
export function detectSystemRegion(): string {
  if (typeof navigator === "undefined") return "";
  const tags = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ].filter((tag): tag is string => typeof tag === "string" && tag.length > 0);
  for (const tag of tags) {
    try {
      const region = new Intl.Locale(tag).region;
      if (region && COUNTRY_RE.test(region)) return region;
    } catch {
      const parts = tag.split(/[-_]/);
      const suffix =
        parts.length > 1 ? parts[parts.length - 1].toUpperCase() : "";
      if (COUNTRY_RE.test(suffix)) return suffix;
    }
  }
  return "";
}

/** the saved choice when set, otherwise the system region, otherwise worldwide */
export function resolveChartCountry(
  setting: string | null | undefined,
  systemRegion: string = detectSystemRegion(),
): string {
  if (isChartCountryCode(setting)) return setting;
  const region = (systemRegion ?? "").trim().toUpperCase();
  return isChartCountryCode(region) ? region : GLOBAL_CHARTS_COUNTRY;
}

function mergePersisted(
  persisted: unknown,
  current: ChartCountryState,
): ChartCountryState {
  const saved = (persisted ?? {}) as Partial<ChartCountryState>;
  const country =
    saved.country === AUTO_CHART_COUNTRY || isChartCountryCode(saved.country)
      ? saved.country
      : AUTO_CHART_COUNTRY;
  return { ...current, country };
}

export const useChartCountryStore = create<ChartCountryState>()(
  persist(
    (set) => ({
      country: AUTO_CHART_COUNTRY,
      setCountry: (country) => {
        const next =
          country === AUTO_CHART_COUNTRY || isChartCountryCode(country)
            ? country
            : AUTO_CHART_COUNTRY;
        set({ country: next });
      },
    }),
    {
      name: CHART_COUNTRY_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ country: state.country }),
      merge: mergePersisted,
    },
  ),
);

/** the chart country Home should use right now */
export function useChartCountry(): string {
  const setting = useChartCountryStore((state) => state.country);
  return resolveChartCountry(setting);
}
