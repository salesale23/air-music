import { MenuSelect } from "@/shared/ui";
import { useTranslation, LOCALE_OPTIONS } from "@/languages";
import logo from "@/assets/logo.webp";
import { DitheredAirArt } from "./DitheredAirArt";

// Panel layout, logo sizing, menu placement and translation tokens.
const ASIDE_CLASS =
  "relative hidden h-full flex-col justify-between overflow-hidden p-[28px] md:flex";
const BRAND_ROW_CLASS = "relative z-10 flex items-center";
const LOGO_ALT = "Air";
const LOGO_WIDTH = 45;
const LOGO_HEIGHT = 35;
const LOGO_CLASS = "theme-logo h-[24px] w-auto object-contain select-none";
const LOCALE_ROW_CLASS = "relative z-10 w-fit";
const MENU_SIDE = "top";
const MENU_ALIGN = "start";
const LOCALE_MENU_CLASS =
  "min-w-[132px] bg-bg-panel/90 backdrop-blur-2xl hover:bg-bg-panel";
const LANGUAGE_LABEL_KEY = "login.select_language";

export function LoginBrandPanel() {
  const { locale, setLocale, t } = useTranslation();
  const languageLabel = t(LANGUAGE_LABEL_KEY);

  return (
    <aside className={ASIDE_CLASS}>
      <DitheredAirArt />

      <div className={BRAND_ROW_CLASS}>
        <img
          src={logo}
          alt={LOGO_ALT}
          width={LOGO_WIDTH}
          height={LOGO_HEIGHT}
          draggable={false}
          className={LOGO_CLASS}
        />
      </div>

      <div className={LOCALE_ROW_CLASS}>
        <MenuSelect
          options={LOCALE_OPTIONS}
          value={locale}
          onChange={setLocale}
          side={MENU_SIDE}
          align={MENU_ALIGN}
          className={LOCALE_MENU_CLASS}
          aria-label={languageLabel}
        />
      </div>
    </aside>
  );
}

export default LoginBrandPanel;
