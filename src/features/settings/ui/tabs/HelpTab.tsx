import { useTranslation } from "@/languages";
import { openExternalUrl } from "@/shared/lib/openExternal";
import {
  HELP_DOCS,
  helpDocById,
  helpDocIdForHref,
  type HelpDocId,
} from "./helpDocs";
import { parseMarkdown } from "./markdown";

const FAQ_SUPPORT_TEXT =
  "Tracks that won't play, playlist import failures, and sign-in limits are covered in the FAQ. If you are still stuck, paste the details from the error screen into a message — Air keeps no telemetry, so nothing is sent automatically.";

const DOC_PANEL_CLASS =
  "min-h-[340px] w-full rounded-panel bg-fill-subtle p-[28px]";
const BACK_LINK_CLASS =
  "rounded-full bg-fill px-[12px] py-[5px] text-label font-[600] text-text-primary transition-colors hover:bg-fill-hover";
const DOC_CARD_CLASS =
  "block rounded-panel bg-fill-subtle p-[18px] transition-colors hover:bg-fill-hover";

/** in-app help links switch to that doc; everything else opens in a new browser tab */
function followHelpLink(href: string): void {
  const target = helpDocIdForHref(href);
  if (target) {
    window.location.hash = "#/help/" + target;
    return;
  }
  openExternalUrl(href);
}

export function HelpTab({
  docId,
  onOpenDoc,
}: {
  docId?: HelpDocId;
  onOpenDoc?: () => void;
}) {
  const { t } = useTranslation();
  const doc = docId ? helpDocById(docId) : undefined;

  if (doc) {
    return (
      <div className={DOC_PANEL_CLASS}>
        <div className="mb-[14px] flex items-center gap-[8px]">
          <a href="#/help" className={BACK_LINK_CLASS}>
            {t("settings.help.back")}
          </a>
          <span className="text-label font-[500] text-text-tertiary">
            {t(doc.titleKey)}
          </span>
        </div>
        <div className="max-w-[760px]">
          {parseMarkdown(doc.source, followHelpLink)}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[340px] w-full flex-col gap-[10px]">
      <p className="m-0 max-w-[640px] text-body leading-relaxed text-text-secondary">
        {FAQ_SUPPORT_TEXT}
      </p>
      <div className="grid grid-cols-1 gap-[10px] sm:grid-cols-2">
        {HELP_DOCS.map((entry) => (
          <a
            key={entry.id}
            href={"#/help/" + entry.id}
            onClick={() => onOpenDoc?.()}
            className={DOC_CARD_CLASS}
          >
            <div className="text-title font-[600] text-text-primary">
              {t(entry.titleKey)}
            </div>
            <div className="mt-[4px] text-body text-text-secondary">
              {t("settings.help.open")}
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
