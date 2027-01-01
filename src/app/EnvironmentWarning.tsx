import { useState } from "react";
import { WarningFill } from "@mingcute/react";
import { useTranslation } from "@/languages";

// Storage key, translation keys and class tokens for the browser-only notice.
const SKIP_KEY = "air:env-warning-skipped";
const SKIPPED_FLAG = "1";
const MESSAGE_KEY = "common.env_warning";
const DISMISS_KEY = "common.env_skip";
const DISMISS_BUTTON_TYPE = "button";
const WARNING_ICON_SIZE = 16;
const BANNER_CLASS =
  "fixed left-1/2 top-[12px] z-[150] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 rounded-lg bg-[#221d0e] px-[14px] py-[10px]";
const ROW_CLASS = "flex items-center gap-[10px]";
const ICON_CLASS = "shrink-0 text-amber-200/90";
const MESSAGE_CLASS =
  "m-0 min-w-0 flex-1 text-[12.5px] leading-[1.45] font-[500] text-[#f0e6c8]";
const DISMISS_CLASS =
  "shrink-0 rounded-control bg-transparent border border-[#f0e6c8]/25 px-[10px] py-[4px] text-caption font-[600] text-[#f0e6c8] hover:bg-white/10 cursor-pointer transition-colors";

function wasSkipped(): boolean {
  try {
    return sessionStorage.getItem(SKIP_KEY) === SKIPPED_FLAG;
  } catch {
    return false;
  }
}

function persistSkip(): void {
  try {
    sessionStorage.setItem(SKIP_KEY, SKIPPED_FLAG);
  } catch {
    // Private mode: the dismissal only lasts until the next reload.
  }
}

// Development aid shown when the frontend runs in a plain browser instead of
// Electron: deep links and offline diagnostics need the desktop bridge.
export default function EnvironmentWarning() {
  const { t } = useTranslation();
  const [skipped, setSkipped] = useState(wasSkipped);

  if (typeof window !== "undefined" && window.airElectron) return null;
  if (skipped) return null;

  const skip = () => {
    persistSkip();
    setSkipped(true);
  };

  return (
    <div className={BANNER_CLASS}>
      <div className={ROW_CLASS}>
        <WarningFill size={WARNING_ICON_SIZE} className={ICON_CLASS} />
        <p className={MESSAGE_CLASS}>{t(MESSAGE_KEY)}</p>
        <button
          type={DISMISS_BUTTON_TYPE}
          onClick={skip}
          className={DISMISS_CLASS}
        >
          {t(DISMISS_KEY)}
        </button>
      </div>
    </div>
  );
}
