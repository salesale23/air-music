import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeftLine } from "@mingcute/react";
import { useTranslation } from "@/languages";

export interface StickyHeaderProps {
  isScrolled: boolean;
  title?: string;
  thumbnail?: ReactNode;
  showBack?: boolean;
  onBack?: () => void;
  rightContent?: ReactNode;
  fallbackBackRoute?: string;
  className?: string;
}

const BAR_HEIGHT = "56px";
const BACK_BUTTON_CLASS =
  "group inline-flex h-[32px] shrink-0 items-center gap-[6px] rounded-control px-[10px] active:scale-[0.94] transition-all cursor-pointer select-none pointer-events-auto text-body font-[500] border-0 !border-none bg-bg-panel/85 backdrop-blur-xl text-text-primary hover:bg-bg-panel";
const META_PILL_CLASS =
  "inline-flex items-center gap-[8px] h-[32px] pl-[4px] pr-[12px] rounded-control min-w-0 max-w-[calc(100vw-360px)] select-none transition-all duration-200 ease-out bg-bg-panel/85 backdrop-blur-xl text-text-primary";
const META_SHOWN_CLASS =
  "opacity-100 translate-x-0 scale-100 pointer-events-auto";
const META_HIDDEN_CLASS =
  "opacity-0 -translate-x-2.5 scale-95 pointer-events-none";

type Navigate = ReturnType<typeof useNavigate>;

/** back to the caller's handler, the previous page, or the fallback route when there is no history */
function leavePage(
  onBack: (() => void) | undefined,
  navigate: Navigate,
  historyLength: number,
  fallbackRoute: string,
): void {
  if (onBack) {
    onBack();
    return;
  }
  if (historyLength > 1) {
    navigate(-1);
    return;
  }
  navigate(fallbackRoute);
}

export function StickyHeader({
  isScrolled,
  title,
  thumbnail,
  showBack = true,
  onBack,
  rightContent,
  fallbackBackRoute = "/library",
  className = "",
}: StickyHeaderProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const hasMetadata = Boolean(thumbnail || title);

  return (
    <div
      className={`sticky top-0 z-20 w-full pointer-events-none select-none ${className}`}
      style={{ height: BAR_HEIGHT, marginBottom: "-56px" }}
      data-window-drag
    >
      <div className="relative flex items-center justify-between px-[32px] h-[56px] min-w-0">
        <div className="flex items-center gap-[8px] min-w-0">
          {showBack && (
            <button
              type="button"
              onClick={() =>
                leavePage(
                  onBack,
                  navigate,
                  window.history.length,
                  fallbackBackRoute,
                )
              }
              aria-label={t("common.back")}
              data-no-tooltip="true"
              data-no-window-drag
              className={BACK_BUTTON_CLASS}
            >
              <ArrowLeftLine
                size={16}
                className="transition-transform duration-150 group-hover:-translate-x-0.5"
              />
              <span className="relative -left-[1.5px] top-[1px]">
                {t("common.back")}
              </span>
            </button>
          )}

          {hasMetadata && (
            <div
              data-no-window-drag
              className={`${META_PILL_CLASS} ${
                isScrolled ? META_SHOWN_CLASS : META_HIDDEN_CLASS
              }`}
            >
              {thumbnail}

              {title && (
                <span className="text-body font-[600] tracking-[-0.01em] text-text-primary truncate">
                  {title}
                </span>
              )}
            </div>
          )}
        </div>

        {rightContent && (
          <div
            className="flex items-center gap-[8px] pointer-events-auto"
            data-no-window-drag
          >
            {rightContent}
          </div>
        )}
      </div>
    </div>
  );
}

export default StickyHeader;
