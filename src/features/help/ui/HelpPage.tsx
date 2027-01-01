
import { useMemo } from "react";
import { useLocation } from "react-router-dom";
import { Book2, QuestionCircle } from "@solar-icons/react";
import { useTranslation } from "@/languages";
import { PAGE_SCROLL_CLASS } from "@/shared/ui";
import { HelpTab } from "@/features/settings/ui/tabs/HelpTab";
import { helpDocById, type HelpDocId } from "@/features/settings/ui/tabs/helpDocs";

const HELP_SUBTITLE_OPEN = "settings.help.open";
const HELP_SUBTITLE_HOME = "settings.help.subtitle";

export default function HelpPage() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const docId = useMemo<HelpDocId | undefined>(() => {
    const m = pathname.match(/^\/help\/(.+)$/);
    if (!m) return undefined;
    return helpDocById(m[1]) ? (m[1] as HelpDocId) : undefined;
  }, [pathname]);
  return (
    <div className={PAGE_SCROLL_CLASS}>
      <div className="relative z-1 mx-auto w-full max-w-[900px] px-[24px] pb-[24px]">
        <div className="mb-[16px] flex items-center gap-[10px]">
          {docId ? <Book2 size={22} className="text-text-primary" /> : <QuestionCircle size={22} className="text-text-primary" />}
          <div>
            <div className="text-title font-[600] text-text-primary">{t("settings.help.title")}</div>
            <div className="text-body text-text-secondary">{t(docId ? HELP_SUBTITLE_OPEN : HELP_SUBTITLE_HOME)}</div>
          </div>
        </div>
        <HelpTab docId={docId} />
      </div>
    </div>
  );
}
