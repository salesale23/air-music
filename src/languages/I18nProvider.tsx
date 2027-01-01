import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from "react";
import { type Locale, getStoredLocale, storeLocale } from "./locale";
import { createTranslatorSync, type TFunction } from "./translator";

interface I18nContextValue {
  locale: Locale;
  t: TFunction;
  setLocale: (locale: Locale) => void;
  loading: boolean;
}

// Translation keys pushed to the main process for thumbar buttons and tray menu.
const LABEL_KEYS = {
  previous: "thumbar.previous",
  next: "thumbar.next",
  play: "thumbar.play",
  pause: "thumbar.pause",
  openAir: "tray.open_air",
  quitAir: "tray.quit_air",
} as const;

const I18nContext = createContext<I18nContextValue | null>(null);

function buildUiLabels(translate: TFunction) {
  return {
    previous: translate(LABEL_KEYS.previous),
    next: translate(LABEL_KEYS.next),
    play: translate(LABEL_KEYS.play),
    pause: translate(LABEL_KEYS.pause),
    openAir: translate(LABEL_KEYS.openAir),
    quitAir: translate(LABEL_KEYS.quitAir),
  };
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => getStoredLocale());

  const setLocale = useCallback((newLocale: Locale) => {
    storeLocale(newLocale);
    setLocaleState(newLocale);
  }, []);

  useEffect(() => {
    const translate = createTranslatorSync(locale);
    const labels = buildUiLabels(translate);
    window.airElectron?.setMainProcessUiLabels?.(labels);
  }, [locale]);

  const t: TFunction = useMemo(() => createTranslatorSync(locale), [locale]);

  const value = useMemo(
    () => ({ locale, t, setLocale, loading: false }),
    [locale, t, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;
  // Fallback so components never crash during hmr or outside the provider.
  const locale = getStoredLocale();
  return {
    locale,
    t: createTranslatorSync(locale),
    setLocale: storeLocale,
    loading: false,
  };
}
